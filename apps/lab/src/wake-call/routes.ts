import { timingSafeEqual } from "node:crypto"
import { Receiver } from "@upstash/qstash"
import { waitUntil } from "@vercel/functions"
import { Hono } from "hono"
import { z } from "zod"
import { publicUrl, requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { createCallAgent } from "./agent.ts"
import { checkCall, checkPath, dialPath, placeCall } from "./calls.ts"
import { chatRequestSchema, toChatCompletionStream, toModelMessages } from "./openai-compat.ts"
import { describeFresh } from "./persona.ts"
import {
    type CallSession,
    freshLookups,
    isPending,
    parseCallRequest,
    readSession,
    setDone,
    writeLookup
} from "./session.ts"
import {
    claimDelivery,
    claimIncoming,
    readConfig,
    releaseDelivery,
    removePending
} from "./store.ts"
import { isFromTwilio } from "./twilio.ts"

export const wakeCall = new Hono()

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
    const [config, found] = await Promise.all([
        readConfig(),
        sessionId === undefined ? null : readSession(sessionId)
    ])
    if (found === null) {
        //  Someone reached the voice agent without us dialing. Say nothing about him, and hang up.
        log("wake-call.turn-without-session")
        return c.json({ error: "unknown call" }, 403)
    }
    const configMs = Date.now() - startedAt
    const messages = toModelMessages(parsed.data.messages)
    const session = isSilence(parsed.data.messages.at(-1)?.content)
        ? await waitForLookup(found, c.req.raw.signal)
        : found
    const fresh = freshLookups(session, Date.now())
    const last = messages.at(-1)
    if (fresh.length > 0 && last?.role === "user")
        last.content = `${String(last.content)}\n\n${describeFresh(fresh)}`
    const heldMs = Date.now() - startedAt - configMs
    log("wake-call.turn", {
        mode: session.request.mode,
        messages: messages.length,
        freshLookups: fresh.length,
        model: config.llmModel,
        configMs,
        heldMs
    })

    const result = await createCallAgent(config, new Date(), session).stream({
        messages,
        abortSignal: c.req.raw.signal
    })

    return new Response(
        toChatCompletionStream(result.stream, {
            model: config.llmModel,
            forwardedTools: ["end_call"],
            startedAt,
            onSpoken: async () => {
                //  A turn he talked over was dropped, so the result is still news next time.
                if (c.req.raw.signal.aborted) return
                for (const lookup of fresh)
                    await writeLookup(session.id, { ...lookup, shared: true })
            },
            onForward: async ({ outcome }) => {
                if (outcome !== "voicemail") await setDone(session.id)
            }
        }),
        { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } }
    )
})

/** ElevenLabs sends "..." as his turn when he has said nothing for the turn timeout. */
const isSilence = (content: unknown): boolean =>
    typeof content === "string" && /^[.\u2026\s]*$/.test(content)

/** Under ElevenLabs' 15 second limit for a first word, with room for the model to start. */
const HOLD_MS = 10_000
const POLL_MS = 500

/**
 * While he waits quietly for a search, his silent turn is held open until the answer lands, so the
 * caller jumps in with it by itself. If he speaks meanwhile, ElevenLabs drops this turn.
 */
const waitForLookup = async (session: CallSession, signal: AbortSignal): Promise<CallSession> => {
    const until = Date.now() + HOLD_MS
    let current = session
    while (
        !signal.aborted &&
        Date.now() < until &&
        current.lookups.some(lookup => isPending(lookup, Date.now()))
    ) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS))
        current = (await readSession(session.id)) ?? current
    }
    return current
}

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

/**
 * He rings our number, we decline, and ring him straight back. Caller id can be faked, so it only
 * ever causes a call to his real phone; nobody who fakes it gets to talk to the assistant.
 */
export const incomingPath = "/wake-call/incoming"

wakeCall.post("/incoming", async c => {
    const form = Object.fromEntries(new URLSearchParams(await c.req.text()))
    if (!isFromTwilio(c.req.header("x-twilio-signature"), `${publicUrl()}${incomingPath}`, form)) {
        log("wake-call.incoming-unsigned")
        return c.json({ error: "invalid signature" }, 401)
    }
    const known = form.From === requireEnv("OPERATOR_PHONE_NUMBER")
    const ring = known && (await claimIncoming())
    log("wake-call.incoming", { known, ring })
    if (ring)
        waitUntil(
            placeCall({
                mode: "koa",
                reason: "he just rang you, and you are ringing him straight back",
                attempt: 1
            }).catch((error: unknown) =>
                log("wake-call.incoming-failed", { error: describeError(error) })
            )
        )
    return c.body(
        '<?xml version="1.0" encoding="UTF-8"?><Response><Reject reason="busy"/></Response>',
        200,
        {
            "content-type": "text/xml"
        }
    )
})
