import { Client } from "@upstash/qstash"
import { publicUrl, requireEnv } from "../env.ts"
import { log } from "../log.ts"
import { answerBrief, comebackBrief, prepareBrief } from "./brief.ts"
import { listConversations, readConversation, registerCall } from "./elevenlabs.ts"
import { hasLetter, letterAudioUrl, letterToken, readLetter } from "./letter.ts"
import { escapeHtml, letterBody } from "./letter-page.ts"
import { catchUp, forget, readWords, summarizeCall } from "./memory.ts"
import {
    afterCall,
    type CallMode,
    type CallRequest,
    type CallSession,
    claimRedial,
    createSession,
    type EarlierLine,
    endChain,
    holdChain,
    missesAfter,
    playsLetter,
    readSession,
    readSessionByCall,
    readStop,
    releaseRedial,
    setCallSid,
    setLetterStarted,
    setMachine,
    startChain,
    wantsRedial
} from "./session.ts"
import {
    addPending,
    listPending,
    readConfig,
    readResources,
    removePending,
    type WakeBrief,
    type WakeConfig
} from "./store.ts"
import { callStatus, dial, hangUp } from "./twilio.ts"

/**
 * Placing and scheduling calls. The only number this feature ever dials is the operator's own,
 * read from the environment: no caller, tool, or schedule can choose a destination.
 */

export const answeredPath = "/wake-call/answered"
export const machinePath = "/wake-call/machine"
export const endedPath = "/wake-call/ended"
/** Where Twilio goes when the voice agent leaves the line. */
export const afterPath = "/wake-call/after"
/** Where Koa comes back after the letter has played. */
export const rejoinPath = "/wake-call/rejoin"

const twiml = (verbs: string): string =>
    `<?xml version="1.0" encoding="UTF-8"?><Response>${verbs}</Response>`

/**
 * The voice agent's TwiML, then a visit to us when the agent leaves the line. Twilio carries on
 * after <Connect> once the stream closes, so the call can play the letter or simply end.
 */
export const withAfter = (agentTwiml: string): string => {
    const parts = agentTwiml.split("</Response>")
    if (parts.length !== 2) throw new Error("Unexpected TwiML from ElevenLabs")
    return `${parts[0]}<Redirect method="POST">${publicUrl()}${afterPath}</Redirect></Response>${parts[1]}`
}

const ring = async (
    request: CallRequest,
    brief: WakeBrief,
    earlier: EarlierLine[] = []
): Promise<string> => {
    const sessionId = await createSession(request, brief, earlier)
    const callSid = await dial({
        from: requireEnv("TWILIO_PHONE_NUMBER"),
        to: requireEnv("OPERATOR_PHONE_NUMBER"),
        answeredUrl: `${publicUrl()}${answeredPath}`,
        machineUrl: `${publicUrl()}${machinePath}`,
        endedUrl: `${publicUrl()}${endedPath}`
    })
    await setCallSid(sessionId, callSid)
    log("wake-call.dialed", { ...request, callSid })
    if (wantsRedial(request)) await scheduleCheck(sessionId)
    return callSid
}

/**
 * Starts a call. A call that rings until he is up starts its own chain, and is not placed at all
 * while another chain is ringing him. Returns the Twilio call, or null when it was not placed.
 */
export const placeCall = async (request: CallRequest): Promise<string | null> => {
    const chain = wantsRedial(request) ? await startChain() : undefined
    if (chain === null) {
        log("wake-call.chain-busy", { reason: request.reason })
        return null
    }
    try {
        const config = await readConfig()
        //  Nobody is on the line yet, so there is time to finish the notes on the last call.
        await catchUp(config)
        return await ring({ ...request, chain }, await prepareBrief(config, request))
    } catch (error) {
        await endChain(chain)
        throw error
    }
}

const voiceFor = (config: WakeConfig, mode: CallMode): string =>
    mode === "morning" ? config.voiceId : config.koaVoiceId

export const agentId = async (): Promise<string> => {
    const resources = await readResources()
    if (resources.agentId === undefined)
        throw new Error("No ElevenLabs agent yet. Run: pnpm lab agent sync")
    return resources.agentId
}

/** Rings him to carry on an earlier conversation, with everything said on it still in mind. */
export const resumeCall = async (opener: string): Promise<string> => {
    const last = (await listConversations(await agentId())).find(
        past => past.status === "done" && past.seconds > 30
    )
    if (last === undefined) throw new Error("No past conversation to resume")
    const { id, lines } = await readConversation(last.id)
    log("wake-call.resuming", { conversationId: id, lines: lines.length })
    return ring(
        {
            mode: "koa",
            reason: "the last call was cut off, and you are picking up exactly where he left off",
            attempt: 1
        },
        { ...(await answerBrief()), opener },
        lines.map(({ role, content }) => ({ role, content }))
    )
}

/** He picked up a call we placed: returns what connects it to the voice agent. */
export const connectCall = async (callSid: string): Promise<string> => {
    const session = await readSessionByCall(callSid)
    if (session === null) throw new Error(`No call session for ${callSid}`)
    return withAfter(
        await registerCall({
            agentId: await agentId(),
            from: requireEnv("TWILIO_PHONE_NUMBER"),
            to: requireEnv("OPERATOR_PHONE_NUMBER"),
            direction: "outbound",
            firstMessage: session.brief.opener,
            voiceId: voiceFor(await readConfig(), session.request.mode),
            sessionId: session.id,
            mode: session.request.mode
        })
    )
}

/** He rang us: Koa answers, with nothing slow in the way. */
export const answerCall = async (
    callSid: string
): Promise<{ twiml: string; sessionId: string }> => {
    const request: CallRequest = { mode: "koa", reason: "he rang you", attempt: 1 }
    const [config, brief, agent] = await Promise.all([readConfig(), answerBrief(), agentId()])
    const sessionId = await createSession(request, brief)
    await setCallSid(sessionId, callSid)
    const twiml = await registerCall({
        agentId: agent,
        from: requireEnv("OPERATOR_PHONE_NUMBER"),
        to: requireEnv("TWILIO_PHONE_NUMBER"),
        direction: "inbound",
        firstMessage: brief.opener,
        voiceId: voiceFor(config, request.mode),
        sessionId,
        mode: request.mode
    })
    return { twiml: withAfter(twiml), sessionId }
}

const LETTER_MINUTES = 60

/**
 * The voice agent left the line. If it left to play his letter, play it: then Koa comes back,
 * and a morning call ends there, its job done. Otherwise the call is over.
 */
export const afterAgent = async (callSid: string): Promise<string> => {
    const session = await readSessionByCall(callSid)
    if (session === null || !playsLetter(session)) return twiml("<Hangup/>")
    const audio = letterAudioUrl(letterToken(new Date(), LETTER_MINUTES * 60_000))
    const next =
        session.request.mode === "koa"
            ? `<Redirect method="POST">${publicUrl()}${rejoinPath}</Redirect>`
            : "<Hangup/>"
    log("wake-call.letter-playing", { mode: session.request.mode })
    return twiml(`<Play>${escapeHtml(audio)}</Play>${next}`)
}

const BACK_LINES = ["That's the letter.", "And that's the letter.", "That's it, that's the letter."]

/** Koa is back after the letter, as a new conversation that remembers the one before it. */
export const rejoinCall = async (callSid: string, direction: string): Promise<string> => {
    const previous = await readSessionByCall(callSid)
    if (previous === null) throw new Error(`No call session for ${callSid}`)
    const [config, words, agent] = await Promise.all([
        readConfig(),
        readWords(previous.id),
        agentId()
    ])
    const letter = hasLetter(config) ? letterBody(await readLetter(config)) : ""
    const request: CallRequest = {
        mode: "koa",
        reason: `the recording of his letter just finished playing, in his own voice, and you are back on the line with him. Do not read it out again. The letter:\n${letter}`,
        attempt: 1
    }
    const brief = {
        ...(await answerBrief()),
        opener: BACK_LINES[Math.floor(Math.random() * BACK_LINES.length)] ?? "That's the letter."
    }
    const sessionId = await createSession(request, brief, [...previous.earlier, ...words])
    await Promise.all([setLetterStarted(sessionId), setCallSid(sessionId, callSid)])
    const inbound = direction === "inbound"
    return withAfter(
        await registerCall({
            agentId: agent,
            from: requireEnv(inbound ? "OPERATOR_PHONE_NUMBER" : "TWILIO_PHONE_NUMBER"),
            to: requireEnv(inbound ? "TWILIO_PHONE_NUMBER" : "OPERATOR_PHONE_NUMBER"),
            direction: inbound ? "inbound" : "outbound",
            firstMessage: brief.opener,
            voiceId: voiceFor(config, request.mode),
            sessionId,
            mode: request.mode
        })
    )
}

/** A machine picked up: hang up before anything is left on it. The end of the call redials. */
export const leaveMachine = async (callSid: string): Promise<void> => {
    const session = await readSessionByCall(callSid)
    if (session !== null) await setMachine(session.id)
    await hangUp(callSid)
}

let qstash: Client | undefined
const client = (): Client => {
    qstash ??= new Client({ token: requireEnv("QSTASH_TOKEN") })
    return qstash
}

export const dialPath = "/wake-call/dial"
export const dialUrl = (): string => `${publicUrl()}${dialPath}`

export const checkPath = "/wake-call/check"
const CHECK_SECONDS = 60

const scheduleCheck = async (session: string): Promise<void> => {
    await client().publishJSON({
        url: `${publicUrl()}${checkPath}`,
        body: { session },
        delay: CHECK_SECONDS,
        retries: 2
    })
}

/** Decides what follows a call, and rings straight back if he is not up. */
const settle = async (
    session: CallSession,
    status: string
): Promise<"wait" | "stop" | "redial"> => {
    const [config, stoppedAt] = await Promise.all([readConfig(), readStop()])
    const { maxAttempts, maxCalls } = config
    const next = afterCall(session, status, { maxAttempts, maxCalls, stoppedAt })
    const attempt = session.request.attempt + 1
    const misses = missesAfter(session)
    log("wake-call.settled", { status, attempt: session.request.attempt, misses, next })
    if (next === "stop") await endChain(session.request.chain)
    //  Twilio's report and the safety check can both get here; only the first one rings.
    if (next !== "redial" || !(await claimRedial(session.id))) return next
    //  A newer chain took over (or `call stop` cleared it): this one must not ring alongside it.
    if (!(await holdChain(session.request.chain))) {
        log("wake-call.chain-replaced", { attempt: session.request.attempt })
        return "stop"
    }
    try {
        await ring(
            {
                ...session.request,
                attempt,
                misses,
                reason:
                    misses === 0
                        ? `he picked up the last call but is still not up, so you hung up and rang straight back to make the phone ring loud. This is call ${attempt}`
                        : `he is not up yet: he missed the last call or declined it. This is call ${attempt}`
            },
            comebackBrief(session.brief, attempt)
        )
    } catch (error) {
        await releaseRedial(session.id)
        throw error
    }
    return next
}

/** Twilio says a call is over, however it ended. Returns the note-taking still to do. */
export const endCall = async (callSid: string, status: string): Promise<() => Promise<void>> => {
    const session = await readSessionByCall(callSid)
    if (session === null) throw new Error(`No call session for ${callSid}`)
    if (session.machine) await forget(session.id)
    await settle(session, status)
    //  Left to the route to run after answering Twilio, so a redial never waits for it.
    return async () => {
        if (!session.machine) await summarizeCall(await readConfig(), session.id)
    }
}

/** Looks in every minute, in case Twilio's report that the call ended never arrived. */
export const checkCall = async (sessionId: string): Promise<void> => {
    const session = await readSession(sessionId)
    if (session === null) throw new Error(`No call session ${sessionId}`)
    if (session.callSid === null) throw new Error(`Call session ${sessionId} has no Twilio call`)
    if ((await settle(session, await callStatus(session.callSid))) === "wait")
        await scheduleCheck(sessionId)
}

/** QStash calls the dial route at `at`. Retried deliveries are deduplicated by the route. */
export const scheduleOnce = async (at: Date, request: CallRequest): Promise<string> => {
    const { reason } = request
    const { messageId } = await client().publishJSON({
        url: dialUrl(),
        //  Booking is about when he goes to sleep, so a morning call knows how long he slept.
        body: { ...request, bookedAt: request.bookedAt ?? new Date().toISOString() },
        notBefore: Math.floor(at.getTime() / 1000),
        retries: 2
    })
    await addPending(messageId, at, reason, request.mode)
    log("wake-call.scheduled", { messageId, at: at.toISOString(), reason })
    return messageId
}

export const scheduleDaily = async (cronUtc: string, request: CallRequest): Promise<string> => {
    const { scheduleId } = await client().schedules.create({
        destination: dialUrl(),
        cron: cronUtc,
        body: JSON.stringify(request),
        headers: { "content-type": "application/json" },
        retries: 2
    })
    log("wake-call.daily-scheduled", { scheduleId, cronUtc })
    return scheduleId
}

export const listScheduled = async () => {
    const [pending, schedules] = await Promise.all([listPending(), client().schedules.list()])
    return {
        pending,
        daily: schedules.filter(schedule => schedule.destination === dialUrl())
    }
}

/** Cancels a one-off (message id) or a daily schedule (schedule id). */
export const cancel = async (id: string): Promise<"once" | "daily"> => {
    const { pending, daily } = await listScheduled()
    if (pending.some(call => call.messageId === id)) {
        await client().messages.delete(id)
        await removePending(id)
        return "once"
    }
    if (daily.some(schedule => schedule.scheduleId === id)) {
        await client().schedules.delete(id)
        return "daily"
    }
    throw new Error(`No scheduled wake call with id ${id}. Run: pnpm lab call list`)
}

const CALLBACK = "callback: "

/** Schedules the callback he asked for. A new one replaces any earlier one, so only one waits. */
export const scheduleCallback = async (at: Date, request: CallRequest): Promise<void> => {
    const now = new Date().toISOString()
    const earlier = (await listPending()).filter(
        call => call.reason.startsWith(CALLBACK) && call.at > now
    )
    await scheduleOnce(at, { ...request, reason: `${CALLBACK}${request.reason}` })
    for (const call of earlier) await cancel(call.messageId)
}
