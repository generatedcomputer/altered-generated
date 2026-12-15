import { Client } from "@upstash/qstash"
import { publicUrl, requireEnv } from "../env.ts"
import { log } from "../log.ts"
import { prepareBrief } from "./brief.ts"
import { startOutboundCall } from "./elevenlabs.ts"
import {
    afterCall,
    type CallRequest,
    createSession,
    readSession,
    readStop,
    setCallSid,
    wantsRedial
} from "./session.ts"
import { addPending, listPending, readConfig, readResources, removePending } from "./store.ts"
import { callStatus } from "./twilio.ts"

/**
 * Placing and scheduling calls. The only number this feature ever dials is the operator's own,
 * read from the environment: no caller, tool, or schedule can choose a destination.
 */

export const placeCall = async (
    request: CallRequest
): Promise<{ conversationId: string | null }> => {
    const { agentId, phoneNumberId } = await readResources()
    if (agentId === undefined) throw new Error("No ElevenLabs agent yet. Run: pnpm lab agent sync")
    if (phoneNumberId === undefined)
        throw new Error("No phone number yet. Run: pnpm lab phone import")

    const brief = await prepareBrief(await readConfig(), request)
    const sessionId = await createSession(request, brief)
    const result = await startOutboundCall({
        agentId,
        phoneNumberId,
        firstMessage: brief.opener,
        sessionId,
        to: requireEnv("OPERATOR_PHONE_NUMBER")
    })
    if (!result.success) throw new Error(`ElevenLabs refused the call: ${result.message}`)
    log("wake-call.dialed", { ...request, conversationId: result.conversation_id ?? null })
    if (result.callSid !== undefined) await setCallSid(sessionId, result.callSid)
    if (wantsRedial(request)) await scheduleCheck(sessionId)
    return { conversationId: result.conversation_id ?? null }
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

/** Looks at how a call went a minute later, and rings again if he is not up. */
export const checkCall = async (sessionId: string): Promise<void> => {
    const session = await readSession(sessionId)
    if (session === null) throw new Error(`No call session ${sessionId}`)
    if (session.callSid === null) throw new Error(`Call session ${sessionId} has no Twilio call`)
    const [status, config, stoppedAt] = await Promise.all([
        callStatus(session.callSid),
        readConfig(),
        readStop()
    ])
    const next = afterCall(session, status, { maxAttempts: config.maxAttempts, stoppedAt })
    const { attempt } = session.request
    log("wake-call.checked", { status, attempt, next })
    if (next === "wait") await scheduleCheck(sessionId)
    if (next === "redial")
        await placeCall({
            ...session.request,
            attempt: attempt + 1,
            reason: `he did not get up: the last call went unanswered or he hung up on you. This is attempt ${attempt + 1}`
        })
}

/** QStash calls the dial route at `at`. Retried deliveries are deduplicated by the route. */
export const scheduleOnce = async (at: Date, request: CallRequest): Promise<string> => {
    const { reason } = request
    const { messageId } = await client().publishJSON({
        url: dialUrl(),
        body: request,
        notBefore: Math.floor(at.getTime() / 1000),
        retries: 2
    })
    await addPending(messageId, at, reason)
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
