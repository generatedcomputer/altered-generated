import { cancel, listScheduled, scheduleDaily, scheduleOnce } from "./calls.ts"
import { type CallMode, modeSchema, parseCallRequest } from "./session.ts"
import { cronLocalTime, dailyCronUtc, formatLocal, parseWhen } from "./time.ts"

/**
 * His calls, as Koa sees them on the phone: what is booked, and booking or cancelling one. The
 * scheduling itself is the same as the CLI's.
 */

export type Alarm = {
    id: string
    repeat: "once" | "daily"
    /** A one-off's time, or a daily call's UTC cron. */
    at: string
    mode: CallMode | null
    note: string
}

const DAY_MS = 24 * 60 * 60 * 1000
/** QStash holds a delayed message for at most a week on this plan. */
const MAX_AHEAD_MS = 7 * DAY_MS

const modeOf = (body: string | undefined): CallMode | null => {
    try {
        return parseCallRequest(JSON.parse(body ?? "{}")).mode
    } catch {
        return null
    }
}

export const listAlarms = async (): Promise<Alarm[]> => {
    const { pending, daily } = await listScheduled()
    return [
        ...pending.map(call => ({
            id: call.messageId,
            repeat: "once" as const,
            at: call.at,
            mode: modeSchema.safeParse(call.mode).data ?? null,
            note: call.reason
        })),
        ...daily.map(schedule => ({
            id: schedule.scheduleId,
            repeat: "daily" as const,
            at: schedule.cron,
            mode: modeOf(schedule.body),
            note: ""
        }))
    ]
}

export const describeAlarm = (alarm: Alarm, now: Date, timeZone: string): string => {
    const when =
        alarm.repeat === "daily"
            ? `every day at ${cronLocalTime(alarm.at, now, timeZone)}`
            : formatLocal(new Date(alarm.at), timeZone)
    const kind = alarm.mode === null ? "" : `, ${alarm.mode} call`
    const note = alarm.note === "" ? "" : ` (${alarm.note})`
    return `${when}${kind}${note}`
}

export const describeAlarms = (alarms: readonly Alarm[], now: Date, timeZone: string): string =>
    alarms.length === 0
        ? "Nothing is booked."
        : alarms.map(alarm => `- ${describeAlarm(alarm, now, timeZone)}`).join("\n")

/** The alarms a spoken time points at: a one-off within the same minute, or a daily call's time. */
export const findAlarms = (
    alarms: readonly Alarm[],
    wanted: { repeat: "once" | "daily"; at: string },
    now: Date,
    timeZone: string
): Alarm[] => {
    if (wanted.repeat === "daily") {
        const cron = dailyCronUtc(wanted.at, now, timeZone)
        return alarms.filter(alarm => alarm.repeat === "daily" && alarm.at === cron)
    }
    const when = parseWhen(wanted.at, now, timeZone).getTime()
    return alarms.filter(
        alarm => alarm.repeat === "once" && Math.abs(Date.parse(alarm.at) - when) < 60_000
    )
}

export const setAlarm = async (
    alarm: { repeat: "once" | "daily"; at: string; mode: CallMode; note: string },
    now: Date,
    timeZone: string
): Promise<string> => {
    const request = { mode: alarm.mode, reason: alarm.note, attempt: 1, misses: 0 }
    //  A turn can be retried, or the caller can book twice in one call: the same call once rang
    //  him from three chains. A call already booked for that minute is the one he asked for.
    const [same] = findAlarms(await listAlarms(), alarm, now, timeZone).filter(
        booked => booked.mode === null || booked.mode === alarm.mode
    )
    if (same !== undefined) return `Already booked: ${describeAlarm(same, now, timeZone)}.`
    if (alarm.repeat === "daily") {
        await scheduleDaily(dailyCronUtc(alarm.at, now, timeZone), request)
        return `Booked: every day at ${cronLocalTime(dailyCronUtc(alarm.at, now, timeZone), now, timeZone)}, ${alarm.mode} call.`
    }
    const when = parseWhen(alarm.at, now, timeZone)
    const ahead = when.getTime() - now.getTime()
    if (ahead <= 0) return `That time is in the past. It is ${formatLocal(now, timeZone)}.`
    if (ahead > MAX_AHEAD_MS)
        return "A one-off call can be at most seven days ahead. A daily call has no limit."
    await scheduleOnce(when, request)
    return `Booked: ${formatLocal(when, timeZone)}, ${alarm.mode} call.`
}

export const cancelAlarm = async (
    wanted: { repeat: "once" | "daily"; at: string },
    now: Date,
    timeZone: string
): Promise<string> => {
    const alarms = await listAlarms()
    const matches = findAlarms(alarms, wanted, now, timeZone)
    const [match] = matches
    if (match === undefined || matches.length > 1)
        return `${matches.length === 0 ? "No booked call matches that." : "More than one call matches that."} Booked now:\n${describeAlarms(alarms, now, timeZone)}`
    await cancel(match.id)
    return `Cancelled: ${describeAlarm(match, now, timeZone)}.`
}
