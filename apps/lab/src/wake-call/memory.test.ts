import { describe, expect, it } from "vitest"
import { describeMemories, isBrief, joinLines, type Memory } from "./memory.ts"

const memory = (over: Partial<Memory>): Memory => ({
    id: "a",
    at: "2026-12-15T06:17:24.000Z",
    mode: "morning",
    summary: null,
    saved: false,
    lines: [],
    ...over
})

describe("joinLines", () => {
    const heard = { turn: 3, lines: [{ role: "user", content: "Raycast is scrapped." }] }

    it("adds the caller's last answer, unless he has spoken since", () => {
        expect(joinLines({ heard, reply: { turn: 3, text: "Got it." } })).toHaveLength(2)
        expect(joinLines({ heard, reply: { turn: 2, text: "Old." } })).toHaveLength(1)
        expect(joinLines(null)).toEqual([])
    })
})

describe("isBrief", () => {
    it("counts only his words", () => {
        const long = "word ".repeat(60)
        expect(isBrief([{ role: "assistant", content: long }])).toBe(true)
        expect(isBrief([{ role: "user", content: long }])).toBe(false)
    })
})

describe("describeMemories", () => {
    it("uses the words themselves until there is a summary", () => {
        const lines = [{ role: "user" as const, content: "Raycast is scrapped." }]
        expect(describeMemories([memory({ lines })], "UTC")).toContain("Him: Raycast is scrapped.")
        const done = describeMemories(
            [memory({ lines: [], summary: "He dropped Raycast." })],
            "UTC"
        )
        expect(done).toContain("He dropped Raycast.")
    })

    it("marks calls the notes already cover, and says nothing when there is nothing", () => {
        expect(describeMemories([memory({ summary: "Plan.", saved: true })], "UTC")).toContain(
            "since added to your notes"
        )
        expect(describeMemories([memory({ summary: "Nothing new." })], "UTC")).toBe("")
        expect(describeMemories([], "UTC")).toBe("")
    })
})
