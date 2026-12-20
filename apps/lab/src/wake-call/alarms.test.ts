import { describe, expect, it } from "vitest"
import { type Alarm, describeAlarms, findAlarms } from "./alarms.ts"
import { cronLocalTime, dailyCronUtc } from "./time.ts"

const zone = "America/Edmonton"
const now = new Date("2026-12-20T23:00:00Z")

describe("alarms", () => {
    const alarms: Alarm[] = [
        {
            id: "a",
            repeat: "daily",
            at: dailyCronUtc("05:00", now, zone),
            mode: "morning",
            note: ""
        },
        {
            id: "b",
            repeat: "once",
            at: "2026-12-21T15:00:00.000Z",
            mode: "koa",
            note: "call the school"
        }
    ]

    it("reads a daily call's time back in his zone", () => {
        expect(cronLocalTime(dailyCronUtc("05:00", now, zone), now, zone)).toBe("5:00 a.m.")
        expect(cronLocalTime(dailyCronUtc("16:30", now, zone), now, zone)).toBe("4:30 p.m.")
    })

    it("finds a call by when it rings, and nothing else", () => {
        expect(findAlarms(alarms, { repeat: "daily", at: "05:00" }, now, zone)).toEqual([alarms[0]])
        expect(findAlarms(alarms, { repeat: "daily", at: "06:00" }, now, zone)).toEqual([])
        expect(findAlarms(alarms, { repeat: "once", at: "2026-12-21T09:00" }, now, zone)).toEqual([
            alarms[1]
        ])
    })

    it("lists what is booked in plain words", () => {
        const text = describeAlarms(alarms, now, zone)
        expect(text).toContain("every day at 5:00 a.m., morning call")
        expect(text).toContain("koa call (call the school)")
        expect(describeAlarms([], now, zone)).toBe("Nothing is booked.")
    })
})
