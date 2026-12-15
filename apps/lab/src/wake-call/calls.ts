import { Client } from "@upstash/qstash"
import { publicUrl, requireEnv } from "../env.ts"
import { log } from "../log.ts"
import { prepareBrief } from "./brief.ts"
import { startOutboundCall } from "./elevenlabs.ts"
import { addPending, listPending, readConfig, readResources, removePending } from "./store.ts"

/**
 * Placing and scheduling calls. The only number this feature ever dials is the operator's own,
 * read from the environment: no caller, tool, or schedule can choose a destination.
 */

export const placeCall = async (reason: string): Promise<{ conversationId: string | null }> => {
    const { agentId, phoneNumberId } = await readResources()
    if (agentId === undefined) throw new Error("No ElevenLabs agent yet. Run: pnpm lab agent sync")
    if (phoneNumberId === undefined)
        throw new Error("No phone number yet. Run: pnpm lab phone import")

    const { opener } = await prepareBrief(await readConfig(), reason)
    const result = await startOutboundCall({
        agentId,
        phoneNumberId,
        firstMessage: opener,
        to: requireEnv("OPERATOR_PHONE_NUMBER")
    })
    if (!result.success) throw new Error(`ElevenLabs refused the call: ${result.message}`)
    log("wake-call.dialed", { reason, conversationId: result.conversation_id ?? null })
    return { conversationId: result.conversation_id ?? null }
}

let qstash: Client | undefined
const client = (): Client => {
    qstash ??= new Client({ token: requireEnv("QSTASH_TOKEN") })
    return qstash
}

export const dialPath = "/wake-call/dial"
export const dialUrl = (): string => `${publicUrl()}${dialPath}`

/** QStash calls the dial route at `at`. Retried deliveries are deduplicated by the route. */
export const scheduleOnce = async (at: Date, reason: string): Promise<string> => {
    const { messageId } = await client().publishJSON({
        url: dialUrl(),
        body: { reason },
        notBefore: Math.floor(at.getTime() / 1000),
        retries: 2
    })
    await addPending(messageId, at, reason)
    log("wake-call.scheduled", { messageId, at: at.toISOString(), reason })
    return messageId
}

export const scheduleDaily = async (cronUtc: string): Promise<string> => {
    const { scheduleId } = await client().schedules.create({
        destination: dialUrl(),
        cron: cronUtc,
        body: JSON.stringify({ reason: "daily" }),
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
export const scheduleCallback = async (at: Date, reason: string): Promise<void> => {
    const now = new Date().toISOString()
    const earlier = (await listPending()).filter(
        call => call.reason.startsWith(CALLBACK) && call.at > now
    )
    await scheduleOnce(at, `${CALLBACK}${reason}`)
    for (const call of earlier) await cancel(call.messageId)
}
