import { createHmac } from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import {
    buildInstructions,
    DEFAULT_KOA_PERSONA,
    DEFAULT_PERSONA,
    describeFresh
} from "./persona.ts"
import { searchFiles } from "./research.ts"
import {
    afterCall,
    type CallSession,
    freshLookups,
    isDone,
    mayRest,
    missesAfter,
    parseCallRequest
} from "./session.ts"
import { isFromTwilio } from "./twilio.ts"

const session = (over: Partial<CallSession> = {}): CallSession => ({
    id: "s",
    request: parseCallRequest({}),
    brief: {
        at: "2026-12-15T10:00:00.000Z",
        opener: "Up.",
        mood: "",
        angles: [],
        comebacks: [],
        knowledge: ""
    },
    callSid: "CA1",
    startedAt: "2026-12-15T10:00:00.000Z",
    plan: null,
    done: false,
    lookups: [],
    turn: 1,
    earlier: [],
    machine: false,
    letterStarted: false,
    letterTurn: null,
    ...over
})
const limits = { maxAttempts: 3, maxCalls: 10, stoppedAt: null }

describe("afterCall", () => {
    it("rings again after a hang-up, voicemail, or no answer", () => {
        for (const status of ["completed", "no-answer", "busy", "failed", "canceled"])
            expect(afterCall(session(), status, limits)).toBe("redial")
    })

    it("waits while the call is live", () => {
        expect(afterCall(session(), "in-progress", limits)).toBe("wait")
    })

    it("stops once he is up, the caller ended it, he said stop, or attempts run out", () => {
        expect(afterCall(session({ plan: "coffee" }), "completed", limits)).toBe("stop")
        expect(afterCall(session({ done: true }), "completed", limits)).toBe("stop")
        expect(
            afterCall(session(), "completed", { ...limits, stoppedAt: "2026-12-15T10:05:00.000Z" })
        ).toBe("stop")
        expect(
            afterCall(
                session({ turn: 0, request: parseCallRequest({ attempt: 3, misses: 2 }) }),
                "completed",
                limits
            )
        ).toBe("stop")
    })

    it("never rings again in koa mode or when turned off", () => {
        const koa = parseCallRequest({ mode: "koa" })
        const once = parseCallRequest({ redial: false })
        expect(afterCall(session({ request: koa }), "completed", limits)).toBe("stop")
        expect(afterCall(session({ request: once }), "completed", limits)).toBe("stop")
    })
})

describe("isDone", () => {
    it("forgets a goodbye he talked over, but not a booked callback", () => {
        expect(isDone({ turn: 4, goodbyeTurn: 4 }, "koa")).toBe(true)
        expect(isDone({ turn: 5, goodbyeTurn: 4 }, "koa")).toBe(false)
        expect(isDone({ turn: 5, done: 1 }, "koa")).toBe(true)
        expect(isDone({}, "koa")).toBe(false)
    })

    it("never lets a morning goodbye end the chain: only a callback or a real reason does", () => {
        expect(isDone({ turn: 4, goodbyeTurn: 4 }, "morning")).toBe(false)
        expect(isDone({ turn: 4, done: 1 }, "morning")).toBe(true)
    })
})

describe("misses in a row", () => {
    it("counts a call he did not talk on, and starts again once he picks up", () => {
        const missed = session({ turn: 0, request: parseCallRequest({ attempt: 4, misses: 2 }) })
        expect(missesAfter(missed)).toBe(3)
        expect(missesAfter({ ...missed, turn: 2 })).toBe(0)
        expect(missesAfter({ ...missed, turn: 2, machine: true })).toBe(3)
    })

    it("keeps ringing after an answered call, past the misses limit, until the total cap", () => {
        const answered = session({ turn: 5, request: parseCallRequest({ attempt: 8, misses: 2 }) })
        expect(afterCall(answered, "completed", limits)).toBe("redial")
        const capped = session({ turn: 5, request: parseCallRequest({ attempt: 10 }) })
        expect(afterCall(capped, "completed", limits)).toBe("stop")
    })
})

describe("sleep", () => {
    const now = new Date("2026-12-29T11:00:00Z")
    it("offers a later call only when he slept less than enough", () => {
        const config = { minSleepHours: 6 }
        expect(mayRest({ bookedAt: "2026-12-29T07:00:00Z" }, config, now)).toBe(true)
        expect(mayRest({ bookedAt: "2026-12-29T04:00:00Z" }, config, now)).toBe(false)
        expect(mayRest({}, config, now)).toBe(false)
    })
})

describe("buildInstructions", () => {
    const config = {
        persona: DEFAULT_PERSONA,
        koaPersona: DEFAULT_KOA_PERSONA,
        context: "",
        timeZone: "UTC",
        maxMinutes: 30,
        stallMinutes: 7,
        minSleepHours: 6,
        letterPath: "",
        letterAudioPath: ""
    }
    const now = new Date("2026-12-15T10:01:00Z")
    const startedAt = "2026-12-15T10:00:50.000Z"

    it("ends on the order to get him up, after anything remembered, until he has a plan", () => {
        const text = buildInstructions(config, now, session(), "He went to bed late.")
        expect(text.indexOf("real wake-up call")).toBeGreaterThan(text.indexOf("went to bed late"))
        const up = session({ plan: "coffee" })
        expect(buildInstructions(config, now, up)).not.toContain("real wake-up call")
    })

    it("warns him before the time limit cuts the line", () => {
        const late = new Date("2026-12-15T10:26:00Z")
        expect(buildInstructions(config, now, session())).not.toContain("cuts off")
        expect(buildInstructions(config, late, session())).toContain("in about 4 minutes")
    })

    it("does not let the call end while a search is running", () => {
        const text = buildInstructions(
            config,
            now,
            session({
                plan: "coffee",
                lookups: [{ id: "l", shared: false, question: "Q?", startedAt }]
            })
        )
        expect(text).toContain("still searching")
        expect(text).not.toContain("The job is done")
    })

    it("treats an ended search as news once, then as background", () => {
        const lookup = { id: "l", question: "Q?", startedAt, answer: "Forty two.", shared: false }
        expect(freshLookups(session({ lookups: [lookup] }), now.getTime())).toEqual([lookup])
        expect(describeFresh([lookup])).toContain("Forty two.")

        const told = session({ lookups: [{ ...lookup, shared: true }] })
        expect(freshLookups(told, now.getTime())).toEqual([])
        expect(buildInstructions(config, now, told)).toContain("told him about it")
    })

    it("reports a search that died", () => {
        const dead = { id: "l", question: "Q?", startedAt: "2026-12-15T09:00:00Z", shared: false }
        expect(describeFresh(freshLookups(session({ lookups: [dead] }), now.getTime()))).toContain(
            "failed"
        )
    })
})

describe("searchFiles", () => {
    it("puts passages matching more terms first, with their place", () => {
        const files = [{ path: "a.md", text: "one apple\n\nnothing\n\nan apple and a pear" }]
        const result = searchFiles(files, ["Apple", "pear"])
        expect(result.indexOf("a.md:5")).toBeGreaterThan(-1)
        expect(result.indexOf("a.md:5")).toBeLessThan(result.indexOf("a.md:1"))
        expect(searchFiles(files, ["kiwi"])).toContain("No matches")
    })
})

describe("isFromTwilio", () => {
    it("accepts only Twilio's signature over the exact form", () => {
        vi.stubEnv("TWILIO_AUTH_TOKEN", "token")
        const url = "https://x.test/incoming"
        const signature = createHmac("sha1", "token").update(`${url}From+1To+2`).digest("base64")
        expect(isFromTwilio(signature, url, { To: "+2", From: "+1" })).toBe(true)
        expect(isFromTwilio(signature, url, { To: "+2", From: "+3" })).toBe(false)
        expect(isFromTwilio(undefined, url, { To: "+2", From: "+1" })).toBe(false)
        vi.unstubAllEnvs()
    })
})

describe("morning rules", () => {
    const config = {
        persona: DEFAULT_PERSONA,
        koaPersona: DEFAULT_KOA_PERSONA,
        context: "",
        timeZone: "UTC",
        maxMinutes: 120,
        stallMinutes: 7,
        minSleepHours: 6,
        letterPath: "",
        letterAudioPath: ""
    }
    const booked = (bookedAt: string) => session({ request: parseCallRequest({ bookedAt }) })
    const at = new Date("2026-12-15T10:02:00Z")

    it("takes no renegotiating after enough sleep, and offers a later call when short", () => {
        expect(buildInstructions(config, at, booked("2026-12-15T03:00:00Z"))).toContain(
            "nothing to renegotiate"
        )
        expect(buildInstructions(config, at, booked("2026-12-15T07:00:00Z"))).toContain(
            "call schedule_callback"
        )
    })

    it("stays on the line, then hangs up to ring straight back", () => {
        expect(buildInstructions(config, at, session())).toContain("You stay on the line")
        const stalled = new Date("2026-12-15T10:08:00Z")
        expect(buildInstructions(config, stalled, session())).toContain("ringing straight back")
    })
})
