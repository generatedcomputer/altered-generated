import { timingSafeEqual } from "node:crypto"
import { Receiver } from "@upstash/qstash"
import { waitUntil } from "@vercel/functions"
import type { TextStreamPart, ToolSet } from "ai"
import { Hono } from "hono"
import { z } from "zod"
import { publicUrl, requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { createCallAgent } from "./agent.ts"
import {
    afterAgent,
    afterPath,
    answerCall,
    answeredPath,
    checkCall,
    checkPath,
    connectCall,
    dialPath,
    endCall,
    endedPath,
    leaveMachine,
    machinePath,
    placeCall,
    rejoinCall,
    rejoinPath
} from "./calls.ts"
import { loadKnowledge } from "./knowledge.ts"
import { fetchLetterAudio, isValidToken, parseRange, readLetter, sliceStream } from "./letter.ts"
import { hasLetter } from "./letter-config.ts"
import { renderLetterPage } from "./letter-page.ts"
import { catchUp, describeMemories, hear, recall, replied } from "./memory.ts"
import { chatRequestSchema, toChatCompletionStream, toModelMessages } from "./openai-compat.ts"
import { describeFresh } from "./persona.ts"
import {
    beginTurn,
    parseCallRequest,
    readSession,
    setDone,
    setGoodbye,
    setLetterTurn,
    writeLookup
} from "./session.ts"
import { claimDelivery, readConfig, recordWake, releaseDelivery, removePending } from "./store.ts"
import { speakTurn } from "./turn.ts"
import { hangUp, isFromTwilio } from "./twilio.ts"

export const wakeCall = new Hono()

const STALL_GRACE_MINUTES = 2

/** Constant-time bearer check. Fails closed when the secret is missing or empty. */
const hasLlmSecret = (header: string | undefined): boolean => {
    const expected = Buffer.from(`Bearer ${requireEnv("LAB_LLM_SECRET")}`)
    const given = Buffer.from(header ?? "")
    return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * The custom LLM endpoint. ElevenLabs posts the conversation here on every turn and speaks what
 * streams back. Every path suffix an OpenAI-style client might append is accepted.
 */
wakeCall.on("POST", ["/llm", "/llm/chat/completions", "/llm/v1/chat/completions"], async c => {
    if (!hasLlmSecret(c.req.header("authorization"))) {
        log("wake-call.llm-unauthorized")
        return c.json({ error: "unauthorized" }, 401)
    }

    const parsed = chatRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) {
        log("wake-call.llm-bad-request", { issues: parsed.error.issues.length })
        return c.json({ error: "expected a chat completions request" }, 400)
    }

    const startedAt = Date.now()
    const sessionId = parsed.data.elevenlabs_extra_body?.session
    const [config, session, memories] = await Promise.all([
        readConfig(),
        sessionId === undefined ? null : readSession(sessionId),
        recall(sessionId)
    ])
    if (session === null) {
        //  Someone reached the voice agent without us dialing. Say nothing about him, and hang up.
        log("wake-call.turn-without-session")
        return c.json({ error: "unknown call" }, 403)
    }
    const turn = await beginTurn(session.id)
    //  The caller is told to hang up and ring back once a morning call stalls. If it has not
    //  within a couple of minutes more, the server does it, and the ringtone takes over.
    const onLine = (Date.now() - Date.parse(session.startedAt)) / 60_000
    if (
        session.request.mode === "morning" &&
        session.plan === null &&
        !session.done &&
        session.callSid !== null &&
        onLine > config.stallMinutes + STALL_GRACE_MINUTES
    ) {
        log("wake-call.stall-hangup", { minutes: Math.floor(onLine) })
        await hangUp(session.callSid)
        return c.json({ error: "hung up to ring again" }, 409)
    }
    const spoken = toModelMessages(parsed.data.messages)
    const messages = [...session.earlier, ...spoken]
    const call = { id: session.id, at: session.startedAt, mode: session.request.mode }
    waitUntil(
        hear(
            call,
            turn,
            spoken.filter(line => !isSilence(line.content))
        ).catch(logMemoryFailure)
    )
    const silent = isSilence(messages.at(-1)?.content)
    log("wake-call.turn", {
        mode: session.request.mode,
        turn,
        silent,
        messages: messages.length,
        recentCalls: memories.length,
        unsummarized: memories.filter(memory => memory.summary === null).length,
        model: config.llmModel,
        setupMs: Date.now() - startedAt
    })
    const { signal } = c.req.raw

    const parts = speakTurn({
        session,
        turn,
        messages,
        signal,
        stream: async (current, prompt) =>
            (
                await createCallAgent(config, new Date(), current, {
                    silent,
                    recent: describeMemories(memories, config.timeZone)
                }).stream({
                    messages: prompt,
                    abortSignal: signal
                })
            ).stream,
        reload: () => readSession(session.id),
        describeFresh,
        markShared: lookups =>
            Promise.all(lookups.map(lookup => writeLookup(session.id, { ...lookup, shared: true })))
    })

    return new Response(
        toChatCompletionStream(keepReply(parts, session.id, turn), {
            model: config.llmModel,
            forwardedTools: ["end_call", "play_letter"],
            //  The agent leaves the line the same way; Twilio then plays the letter.
            forwardAs: { play_letter: "end_call" },
            startedAt,
            onForward: async ({ tool, outcome, args }) => {
                if (tool === "play_letter") await setLetterTurn(session.id, turn)
                else if (outcome === "excused") {
                    //  He is up and has somewhere to be: the wake-up is over for today.
                    const reason = typeof args.reason === "string" ? args.reason : "excused"
                    log("wake-call.excused", { reason })
                    await Promise.all([setDone(session.id), recordWake(`Excused: ${reason}`)])
                } else if (outcome !== "voicemail") await setGoodbye(session.id, turn)
            }
        }),
        { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } }
    )
})

const logMemoryFailure = (error: unknown): void =>
    log("wake-call.hear-failed", { error: describeError(error) })

/** Passes a turn through and remembers what was said in it. */
async function* keepReply<TOOLS extends ToolSet>(
    parts: AsyncIterable<TextStreamPart<TOOLS>>,
    id: string,
    turn: number
): AsyncGenerator<TextStreamPart<TOOLS>> {
    let said = ""
    for await (const part of parts) {
        if (part.type === "text-delta") said += part.text
        yield part
    }
    if (said.trim() !== "") waitUntil(replied(id, turn, said.trim()).catch(logMemoryFailure))
}

/** ElevenLabs sends "..." as his turn when he has said nothing for the turn timeout. */
const isSilence = (content: unknown): boolean =>
    typeof content === "string" && /^[.\u2026\s]*$/.test(content)

let receiver: Receiver | undefined

/**
 * Runs a job QStash delivered. The signature is verified against the exact published URL, and
 * replays and retried deliveries run once. A failure is released so QStash's retry gets through.
 */
const onQstash = (path: string, run: (body: unknown, messageId: string) => Promise<void>) =>
    wakeCall.post(path.replace(/^\/wake-call/, ""), async c => {
        receiver ??= new Receiver({
            currentSigningKey: requireEnv("QSTASH_CURRENT_SIGNING_KEY"),
            nextSigningKey: requireEnv("QSTASH_NEXT_SIGNING_KEY")
        })
        const signature = c.req.header("upstash-signature")
        const messageId = c.req.header("upstash-message-id")
        const body = await c.req.text()
        if (signature === undefined || messageId === undefined)
            return c.json({ error: "unsigned" }, 401)
        const valid = await receiver
            .verify({ signature, body, url: `${publicUrl()}${path}` })
            .catch((error: unknown) => {
                log("wake-call.signature-invalid", { path, error: describeError(error) })
                return false
            })
        if (!valid) return c.json({ error: "invalid signature" }, 401)

        if (!(await claimDelivery(signature, messageId))) {
            log("wake-call.duplicate", { path, messageId })
            return c.json({ ok: true, duplicate: true })
        }
        try {
            await run(JSON.parse(body === "" ? "{}" : body), messageId)
            return c.json({ ok: true })
        } catch (error) {
            await releaseDelivery(messageId)
            log("wake-call.job-failed", { path, messageId, error: describeError(error) })
            return c.json({ error: "failed" }, 500)
        }
    })

onQstash(dialPath, async (body, messageId) => {
    await placeCall(parseCallRequest(body))
    await removePending(messageId)
})

onQstash(checkPath, async body => {
    await checkCall(z.object({ session: z.string() }).parse(body).session)
})

/** A request from Twilio, with its signature checked before anything in it is believed. */
const onTwilio = (path: string, run: (form: Record<string, string>) => Promise<string | null>) =>
    wakeCall.post(path.replace(/^\/wake-call/, ""), async c => {
        const form = Object.fromEntries(new URLSearchParams(await c.req.text()))
        if (!isFromTwilio(c.req.header("x-twilio-signature"), `${publicUrl()}${path}`, form)) {
            log("wake-call.twilio-unsigned", { path })
            return c.json({ error: "invalid signature" }, 401)
        }
        try {
            const twiml = await run(form)
            return twiml === null
                ? c.body(null, 204)
                : c.body(twiml, 200, { "content-type": "text/xml" })
        } catch (error) {
            log("wake-call.twilio-failed", { path, error: describeError(error) })
            return c.json({ error: "failed" }, 500)
        }
    })

const callReport = z.object({ CallSid: z.string() })

onTwilio(answeredPath, async form => connectCall(callReport.parse(form).CallSid))

onTwilio(afterPath, async form => afterAgent(callReport.parse(form).CallSid))

onTwilio(rejoinPath, async form => {
    const { CallSid, Direction } = callReport.extend({ Direction: z.string() }).parse(form)
    return rejoinCall(CallSid, Direction)
})

/**
 * His letter, by link only: the signed, expiring token is checked before anything is read. The
 * page and its recording come from the private knowledge base on each visit and are never cached.
 */
const PRIVATE_PAGE = {
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
    "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
}

const EXPIRED = "This link has expired. Ask Koa for a new one."

wakeCall.get("/letter/:token", async c => {
    const token = c.req.param("token")
    if (!isValidToken(token, new Date())) return c.text(EXPIRED, 404, PRIVATE_PAGE)
    const config = await readConfig()
    if (!hasLetter(config)) return c.text("No letter is set up.", 404, PRIVATE_PAGE)
    log("wake-call.letter-opened")
    const page = renderLetterPage(await readLetter(config), `${token}/audio.mp3`)
    return c.html(page, 200, PRIVATE_PAGE)
})

const PASSED_THROUGH = ["etag", "last-modified"]

wakeCall.get("/letter/:token/audio.mp3", async c => {
    if (!isValidToken(c.req.param("token"), new Date())) return c.text(EXPIRED, 404, PRIVATE_PAGE)
    const config = await readConfig()
    if (!hasLetter(config)) return c.text("No letter is set up.", 404, PRIVATE_PAGE)
    const upstream = await fetchLetterAudio(config)
    const total = Number(upstream.headers.get("content-length"))
    if (upstream.body === null || !Number.isFinite(total) || total === 0)
        throw new Error("The letter's recording came back empty")
    const headers = new Headers({
        "content-type": "audio/mpeg",
        "accept-ranges": "bytes",
        "cache-control": "private, max-age=3600",
        "x-robots-tag": "noindex"
    })
    for (const name of PASSED_THROUGH) {
        const value = upstream.headers.get(name)
        if (value !== null) headers.set(name, value)
    }
    let range: ReturnType<typeof parseRange>
    try {
        range = parseRange(c.req.header("range"), total)
    } catch {
        await upstream.body.cancel()
        return c.body(null, 416, { "content-range": `bytes */${total}` })
    }
    if (range === null) {
        headers.set("content-length", String(total))
        return new Response(upstream.body, { status: 200, headers })
    }
    headers.set("content-range", `bytes ${range.start}-${range.end}/${total}`)
    headers.set("content-length", String(range.end - range.start + 1))
    return new Response(sliceStream(upstream.body, range), { status: 206, headers })
})

onTwilio(machinePath, async form => {
    const { CallSid, AnsweredBy } = callReport.extend({ AnsweredBy: z.string() }).parse(form)
    log("wake-call.answered-by", { callSid: CallSid, answeredBy: AnsweredBy })
    if (AnsweredBy.startsWith("machine") || AnsweredBy === "fax") await leaveMachine(CallSid)
    return null
})

onTwilio(endedPath, async form => {
    const { CallSid, CallStatus } = callReport.extend({ CallStatus: z.string() }).parse(form)
    const remember = await endCall(CallSid, CallStatus)
    waitUntil(remember())
    return null
})

/**
 * He rings our number and Koa picks up. Only his number gets through. Caller id can be faked, and
 * he has accepted that risk for his own line.
 */
export const incomingPath = "/wake-call/incoming"

onTwilio(incomingPath, async form => {
    const known = form.From === requireEnv("OPERATOR_PHONE_NUMBER")
    log("wake-call.incoming", { known, verified: form.StirVerstat ?? null })
    if (!known)
        return '<?xml version="1.0" encoding="UTF-8"?><Response><Reject reason="busy"/></Response>'
    const { twiml, sessionId } = await answerCall(callReport.parse(form).CallSid)
    //  Nothing holds up the answer: this call uses the last digest of his work, and reads the last
    //  call word for word if its summary is not ready yet. Both are brought up to date meanwhile.
    waitUntil(
        readConfig().then(config =>
            Promise.all([loadKnowledge(config), catchUp(config, sessionId)])
        )
    )
    return twiml
})
