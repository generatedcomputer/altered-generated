import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { toolsFor } from "./agent.ts"
import { withAfter } from "./calls.ts"
import { isValidToken, letterToken, parseRange, sliceStream } from "./letter.ts"
import { letterBody, letterTitle, renderLetterPage, renderMarkdown } from "./letter-page.ts"
import { buildInstructions, DEFAULT_KOA_PERSONA, DEFAULT_PERSONA } from "./persona.ts"
import { type CallSession, parseCallRequest, playsLetter } from "./session.ts"

beforeEach(() => {
    vi.stubEnv("LAB_LLM_SECRET", "secret")
    vi.stubEnv("LAB_PUBLIC_URL", "https://lab.test")
})
afterEach(() => vi.unstubAllEnvs())

describe("letter links", () => {
    const now = new Date("2026-12-20T12:00:00Z")

    it("open until they expire, and only with their own signature", () => {
        const token = letterToken(now, 60_000)
        expect(isValidToken(token, now)).toBe(true)
        expect(isValidToken(token, new Date(now.getTime() + 61_000))).toBe(false)
        const [expires] = token.split(".")
        expect(isValidToken(`${expires}.AAAAAAAAAAAAAAAAAAAAAA`, now)).toBe(false)
        expect(isValidToken("", now)).toBe(false)
        expect(isValidToken(`${token}.x`, now)).toBe(false)
    })

    it("stop working when the secret changes", () => {
        const token = letterToken(now)
        vi.stubEnv("LAB_LLM_SECRET", "another")
        expect(isValidToken(token, now)).toBe(false)
    })
})

describe("byte ranges of the recording", () => {
    it("reads the forms Safari sends, and refuses what cannot be served", () => {
        expect(parseRange(undefined, 100)).toBeNull()
        expect(parseRange("bytes=0-1", 100)).toEqual({ start: 0, end: 1 })
        expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 })
        expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 })
        expect(parseRange("bytes=0-500", 100)).toEqual({ start: 0, end: 99 })
        expect(() => parseRange("bytes=100-", 100)).toThrow()
    })

    it("cuts exactly those bytes out of chunks of any size", async () => {
        const chunks = [
            new Uint8Array([0, 1, 2]),
            new Uint8Array([3, 4]),
            new Uint8Array([5, 6, 7])
        ]
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                for (const chunk of chunks) controller.enqueue(chunk)
                controller.close()
            }
        })
        const bytes = new Uint8Array(
            await new Response(sliceStream(body, { start: 2, end: 5 })).arrayBuffer()
        )
        expect([...bytes]).toEqual([2, 3, 4, 5])
        const late = new ReadableStream<Uint8Array>({
            start(controller) {
                for (const chunk of chunks) controller.enqueue(chunk)
                controller.close()
            }
        })
        const tail = new Uint8Array(
            await new Response(sliceStream(late, { start: 6, end: 7 })).arrayBuffer()
        )
        expect([...tail]).toEqual([6, 7])
    })
})

describe("the letter page", () => {
    const file =
        "# Alignment (his letter, verbatim)\n\nA note for agents.\n\n---\n\nRiley,\n\nThis is **you** and `edu`.\n\n<script>alert(1)</script>"

    it("shows the letter without the agents' note, with its marks kept but hidden from readers", () => {
        expect(letterTitle(file)).toBe("Alignment")
        expect(letterBody(file).startsWith("Riley,")).toBe(true)
        const html = renderMarkdown(letterBody(file))
        expect(html).toContain('<strong><span class="mark" aria-hidden="true">**</span>you')
        expect(html).toContain("<code>")
        expect(html).not.toContain("A note for agents")
    })

    it("escapes anything that could run", () => {
        const page = renderLetterPage(file, 'x.mp3"><script>')
        expect(page).not.toContain("<script>")
        expect(page).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
    })
})

describe("the agent leaving the line", () => {
    it("is followed by a visit to us, so the call can play the letter", () => {
        const agent =
            '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://x"/></Connect></Response>'
        expect(withAfter(agent)).toContain(
            '</Connect><Redirect method="POST">https://lab.test/wake-call/after</Redirect></Response>'
        )
        expect(() => withAfter("<Response/>")).toThrow()
    })

    it("plays the letter only if nothing was said after it was promised", () => {
        expect(playsLetter({ letterTurn: 4, turn: 4 })).toBe(true)
        expect(playsLetter({ letterTurn: 4, turn: 5 })).toBe(false)
        expect(playsLetter({ letterTurn: null, turn: 4 })).toBe(false)
    })
})

describe("tools on a call", () => {
    const morning = { request: parseCallRequest({}), plan: null, letterStarted: false }
    const koa = { request: parseCallRequest({ mode: "koa" }), plan: null, letterStarted: false }
    const on = { silent: false, letter: true, rest: false }

    it("offers the letter in the morning only once he is up and the link went out", () => {
        expect(toolsFor(morning, on)).not.toContain("play_letter")
        expect(toolsFor({ ...morning, plan: "run" }, on)).not.toContain("play_letter")
        expect(toolsFor({ ...morning, plan: "run", letterStarted: true }, on)).toContain(
            "play_letter"
        )
    })

    it("gives Koa the alarms and the letter, and plays it only after the text", () => {
        const tools = toolsFor(koa, on)
        for (const name of ["list_alarms", "set_alarm", "cancel_alarm", "text_letter"])
            expect(tools).toContain(name)
        expect(tools).not.toContain("play_letter")
        expect(toolsFor({ ...koa, letterStarted: true }, on)).toContain("play_letter")
        expect(toolsFor(koa, { silent: false, letter: false, rest: false })).not.toContain(
            "text_letter"
        )
        expect(toolsFor(koa, { silent: true, letter: true, rest: false })).not.toContain("end_call")
    })

    it("tells the morning caller to offer the letter once his plan is in", () => {
        const config = {
            persona: DEFAULT_PERSONA,
            koaPersona: DEFAULT_KOA_PERSONA,
            context: "",
            timeZone: "UTC",
            maxMinutes: 120,
            stallMinutes: 7,
            minSleepHours: 6,
            letterPath: "letters/a.md",
            letterAudioPath: "letters/a.mp3"
        }
        const session: CallSession = {
            id: "s",
            request: parseCallRequest({}),
            brief: { at: "", opener: "Up.", mood: "", angles: [], comebacks: [], knowledge: "" },
            callSid: "CA1",
            startedAt: "2026-12-20T11:00:00.000Z",
            plan: "run",
            done: false,
            machine: false,
            letterStarted: true,
            letterTurn: null,
            earlier: [],
            lookups: [],
            turn: 3
        }
        const text = buildInstructions(config, new Date("2026-12-20T11:05:00Z"), session)
        expect(text).toContain("call play_letter")
        expect(text).not.toContain("The job is done")
    })
})
