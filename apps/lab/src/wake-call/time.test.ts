import { describe, expect, it } from "vitest"
import { dailyCronUtc, offsetMinutes, parseWhen } from "./time.ts"

const now = new Date("2026-12-14T10:00:00Z")

describe("parseWhen", () => {
    it("reads a relative time", () => {
        expect(parseWhen("in 2h", now, "UTC").toISOString()).toBe("2026-12-14T12:00:00.000Z")
        expect(parseWhen("in 1h 30m", now, "UTC").toISOString()).toBe("2026-12-14T11:30:00.000Z")
        expect(parseWhen("in 45 minutes", now, "UTC").toISOString()).toBe(
            "2026-12-14T10:45:00.000Z"
        )
    })

    it("reads a local time in the configured zone", () => {
        const offset = offsetMinutes(now, "America/Edmonton")
        const expected = new Date(Date.UTC(2026, 11, 15, 4, 0) - offset * 60_000).toISOString()
        expect(parseWhen("2026-12-15T04:00", now, "America/Edmonton").toISOString()).toBe(expected)
    })

    it("reads an ISO time with an offset", () => {
        expect(parseWhen("2026-12-15T09:00:00-06:00", now, "UTC").toISOString()).toBe(
            "2026-12-15T15:00:00.000Z"
        )
    })

    it("refuses anything else", () => {
        expect(() => parseWhen("tomorrow-ish", now, "UTC")).toThrow(/Cannot read/)
        expect(() => parseWhen("in", now, "UTC")).toThrow(/Cannot read/)
    })
})

describe("dailyCronUtc", () => {
    it("converts a local time to a UTC cron", () => {
        expect(dailyCronUtc("04:00", now, "Etc/GMT+6")).toBe("0 10 * * *")
        expect(dailyCronUtc("20:30", now, "Etc/GMT+6")).toBe("30 2 * * *")
        expect(dailyCronUtc("05:15", now, "Asia/Kolkata")).toBe("45 23 * * *")
    })

    it("refuses a bad time", () => {
        expect(() => dailyCronUtc("25:00", now, "UTC")).toThrow()
        expect(() => dailyCronUtc("4am", now, "UTC")).toThrow()
    })
})
