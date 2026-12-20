import type { ModelMessage, TextStreamPart, ToolSet } from "ai"
import type { CallSession, Lookup } from "./session.ts"
import { freshLookups, isPending } from "./session.ts"

/** Between spoken updates while a search runs and he is quiet. */
const LEAVING: readonly string[] = ["end_call", "play_letter"]

const UPDATE_MS = 15_000
const POLL_MS = 500
const UPDATES = [
    "Still looking.",
    "Still going through it, one sec.",
    "Not there yet, still reading.",
    "Almost, hang on."
]

type Parts<TOOLS extends ToolSet> = AsyncIterable<TextStreamPart<TOOLS>>

const words = <TOOLS extends ToolSet>(text: string): TextStreamPart<TOOLS> => ({
    type: "text-delta",
    id: "turn",
    text
})

/**
 * One spoken turn. While a background search is running the turn stays open after its own words, so
 * the answer is spoken the moment it lands instead of waiting for him to say something. If he
 * speaks first, ElevenLabs starts a newer turn and this one stops without saying anything more.
 */
export async function* speakTurn<TOOLS extends ToolSet>(input: {
    session: CallSession
    /** This turn's number on the call. A higher one on the session means he has moved on. */
    turn: number
    messages: ModelMessage[]
    signal: AbortSignal
    stream: (session: CallSession, messages: ModelMessage[]) => Promise<Parts<TOOLS>>
    reload: () => Promise<CallSession | null>
    describeFresh: (lookups: Lookup[]) => string
    markShared: (lookups: Lookup[]) => Promise<unknown>
    pause?: (ms: number) => Promise<unknown>
}): AsyncGenerator<TextStreamPart<TOOLS>> {
    const { messages, signal, turn } = input
    const pause = input.pause ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
    let session = input.session
    let fresh = freshLookups(session, Date.now())

    for (;;) {
        const last = messages.at(-1)
        const note = input.describeFresh(fresh)
        const prompt: ModelMessage[] =
            fresh.length === 0
                ? messages
                : last?.role === "user"
                  ? [
                        ...messages.slice(0, -1),
                        { role: "user", content: `${String(last.content)}\n\n${note}` }
                    ]
                  : [...messages, { role: "user", content: note }]

        let said = ""
        for await (const part of await input.stream(session, prompt)) {
            if (part.type === "text-delta") said += part.text
            yield part
            //  Either one hands the line back to ElevenLabs, so nothing more is said on this turn.
            if (part.type === "tool-call" && LEAVING.includes(part.toolName)) return
        }
        if (said.trim() !== "") {
            messages.push({ role: "assistant", content: said.trim() })
            if (fresh.length > 0 && !signal.aborted) await input.markShared(fresh)
        }

        //  Nothing more to say unless a search is still running.
        const isCurrent = async (): Promise<boolean> => {
            const latest = await input.reload()
            if (latest === null || latest.turn !== turn || signal.aborted) return false
            session = latest
            return true
        }
        if (!(await isCurrent())) return
        const told = new Set(fresh.map(lookup => lookup.id))
        fresh = []
        let waited = 0
        let updates = Math.floor(Math.random() * UPDATES.length)
        while (fresh.length === 0) {
            //  Two searches at once are told together, not one after the other.
            if (!session.lookups.some(lookup => isPending(lookup, Date.now()))) {
                fresh = freshLookups(session, Date.now()).filter(lookup => !told.has(lookup.id))
                if (fresh.length > 0) break
                return
            }
            await pause(POLL_MS)
            waited += POLL_MS
            if (!(await isCurrent())) return
            if (waited % UPDATE_MS === 0) yield words(` ${UPDATES[updates++ % UPDATES.length]} `)
        }
        yield words(" ")
    }
}
