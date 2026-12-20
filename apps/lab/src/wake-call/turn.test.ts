import type { ModelMessage, TextStreamPart, ToolSet } from "ai"
import { describe, expect, it } from "vitest"
import { comebackBrief } from "./brief.ts"
import { describeFresh } from "./persona.ts"
import { type CallSession, parseCallRequest } from "./session.ts"
import { speakTurn } from "./turn.ts"

const pending = () => ({
    id: "l",
    question: "Q?",
    startedAt: new Date().toISOString(),
    shared: false
})
const brief = {
    at: "2026-12-15T10:00:00.000Z",
    opener: "Up.",
    mood: "",
    angles: [],
    comebacks: ["Again.", "Still me."],
    knowledge: ""
}
const base: CallSession = {
    id: "s",
    request: parseCallRequest({ mode: "koa" }),
    brief,
    callSid: "CA1",
    startedAt: "2026-12-15T10:00:00.000Z",
    plan: null,
    done: false,
    lookups: [],
    earlier: [],
    machine: false,
    letterStarted: false,
    letterTurn: null,
    turn: 1
}

/** Runs a turn whose session changes on each reload, and returns what was said and shared. */
const run = async (reloads: CallSession[], replies: string[]) => {
    const prompts: ModelMessage[][] = []
    const shared: string[] = []
    let said = ""
    const parts = speakTurn<ToolSet>({
        session: base,
        turn: 1,
        messages: [{ role: "user", content: "Look it up." }],
        signal: new AbortController().signal,
        stream: async (_session, messages) => {
            prompts.push([...messages])
            const text = replies[prompts.length - 1] ?? ""
            return (async function* () {
                yield { type: "text-delta", id: "t", text } as TextStreamPart<ToolSet>
            })()
        },
        reload: async () => (reloads.length > 1 ? reloads.shift() : reloads[0]) ?? null,
        describeFresh,
        markShared: async lookups => shared.push(...lookups.map(lookup => lookup.id)),
        pause: async () => undefined
    })
    for await (const part of parts) if (part.type === "text-delta") said += part.text
    return { said, prompts, shared }
}

describe("speakTurn", () => {
    it("ends at once when nothing is being searched", async () => {
        const { said, prompts } = await run([base], ["Sure."])
        expect(said).toBe("Sure.")
        expect(prompts).toHaveLength(1)
    })

    it("stays open through a search and says the answer when it lands", async () => {
        const searching = { ...base, lookups: [pending()] }
        const found = { ...base, lookups: [{ ...pending(), answer: "Forty two." }] }
        const { said, prompts, shared } = await run(
            [
                searching,
                searching,
                found,
                { ...base, lookups: [{ ...pending(), answer: "Forty two.", shared: true }] }
            ],
            ["Checking.", "It's forty two."]
        )
        expect(said).toBe("Checking. It's forty two.")
        expect(JSON.stringify(prompts[1])).toContain("Forty two.")
        expect(shared).toEqual(["l"])
    })

    it("gives an update every fifteen seconds", async () => {
        const searching = { ...base, lookups: [pending()] }
        const { said } = await run([...Array(31).fill(searching), base], ["Checking."])
        expect(said.length).toBeGreaterThan("Checking. ".length)
    })

    it("says nothing more once he has started a newer turn", async () => {
        const searching = { ...base, lookups: [pending()] }
        const moved = { ...base, turn: 2, lookups: [{ ...pending(), answer: "Forty two." }] }
        const { said, shared } = await run([searching, moved], ["Checking.", "Stale."])
        expect(said).toBe("Checking.")
        expect(shared).toEqual([])
    })
})

describe("comebackBrief", () => {
    it("opens each redial differently and keeps the chain's start time", () => {
        expect([2, 3, 4].map(attempt => comebackBrief(brief, attempt).opener)).toEqual([
            "Again.",
            "Still me.",
            "Again."
        ])
        expect(comebackBrief(brief, 2).at).toBe(brief.at)
    })
})
