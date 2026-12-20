/**
 * Time handling for wake calls. Everything a person types is read in the configured time zone.
 */

/** The zone's UTC offset in minutes at the given instant, for example -360 for UTC-6. */
export const offsetMinutes = (at: Date, timeZone: string): number => {
    const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
        .formatToParts(at)
        .find(part => part.type === "timeZoneName")?.value
    if (name === undefined) throw new Error(`Cannot read the UTC offset of ${timeZone}`)
    if (name === "GMT") return 0
    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name)
    if (!match) throw new Error(`Unexpected offset format ${name} for ${timeZone}`)
    const [, sign, hours, minutes] = match
    return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes))
}

const formatOffset = (minutes: number): string => {
    const sign = minutes < 0 ? "-" : "+"
    const absolute = Math.abs(minutes)
    const hours = String(Math.floor(absolute / 60)).padStart(2, "0")
    return `${sign}${hours}:${String(absolute % 60).padStart(2, "0")}`
}

/** A readable local time with its offset, for prompts and CLI output. */
export const formatLocal = (at: Date, timeZone: string): string => {
    const text = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
    }).format(at)
    return `${text} (UTC${formatOffset(offsetMinutes(at, timeZone))})`
}

const LOCAL_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
const RELATIVE = /^in\s+(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/i

/**
 * Reads a wake time:
 * - an ISO time with an offset or `Z` (`2026-12-14T04:00:00-06:00`),
 * - a local ISO time without one, read in `timeZone` (`2026-12-14T04:00`),
 * - a relative time (`in 2h`, `in 90m`, `in 1h 30m`).
 */
export const parseWhen = (input: string, now: Date, timeZone: string): Date => {
    const text = input.trim()

    const relative = RELATIVE.exec(text)
    if (relative && (relative[1] !== undefined || relative[2] !== undefined)) {
        const minutes = Number(relative[1] ?? 0) * 60 + Number(relative[2] ?? 0)
        return new Date(now.getTime() + minutes * 60_000)
    }

    const local = LOCAL_ISO.exec(text)
    if (local) {
        const [, year, month, day, hour, minute, second] = local
        const asUtc = Date.UTC(
            Number(year),
            Number(month) - 1,
            Number(day),
            Number(hour),
            Number(minute),
            Number(second ?? 0)
        )
        //  The offset at the wall-clock time, checked again at the result for zones with DST.
        const guess = new Date(asUtc - offsetMinutes(new Date(asUtc), timeZone) * 60_000)
        return new Date(asUtc - offsetMinutes(guess, timeZone) * 60_000)
    }

    if (/[zZ]|[+-]\d{2}:\d{2}$/.test(text)) {
        const parsed = new Date(text)
        if (!Number.isNaN(parsed.getTime())) return parsed
    }

    throw new Error(
        `Cannot read "${input}". Use 2026-12-14T04:00 (local), an ISO time with an offset, or "in 2h 30m".`
    )
}

/** The local time of day a daily UTC cron from `dailyCronUtc` rings at, for example "5:00 a.m.". */
export const cronLocalTime = (cron: string, now: Date, timeZone: string): string => {
    const match = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(cron.trim())
    if (!match) return `cron "${cron}" UTC`
    const at = new Date(now)
    at.setUTCHours(Number(match[2]), Number(match[1]), 0, 0)
    return new Intl.DateTimeFormat("en-CA", {
        timeZone,
        hour: "numeric",
        minute: "2-digit"
    }).format(at)
}

/**
 * A daily cron in UTC for a local `HH:mm`.
 *
 * @remarks
 * UTC on purpose: Alberta dropped daylight saving in late 2026, and a scheduler with an older
 * time zone database would fire an hour off under `CRON_TZ=America/Edmonton`. A fixed UTC cron
 * is exact for a zone with no DST; a zone that still shifts drifts by an hour across the change.
 */
export const dailyCronUtc = (localTime: string, now: Date, timeZone: string): string => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(localTime.trim())
    if (!match) throw new Error(`Cannot read "${localTime}". Use HH:mm, for example 04:00.`)
    const hour = Number(match[1])
    const minute = Number(match[2])
    if (hour > 23 || minute > 59) throw new Error(`"${localTime}" is not a time of day.`)
    const utcMinutes = (((hour * 60 + minute - offsetMinutes(now, timeZone)) % 1440) + 1440) % 1440
    return `${utcMinutes % 60} ${Math.floor(utcMinutes / 60)} * * *`
}
