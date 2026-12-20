import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { generateText } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { redis } from "../redis.ts"
import type { WakeConfig } from "./store.ts"
import { formatLocal } from "./time.ts"

/**
 * What was said on recent calls, so the next one carries on from it even when nobody has brought
 * the knowledge base up to date in between. Our server hears every turn, so each call is kept word
 * for word as it happens; once it ends, a short summary takes over. A call that starts before the
 * summary is ready reads the words themselves, so no call ever starts without the last one.
 */

const lineSchema = z.object({ role: z.enum(["user", "assistant"]), content: z.string() })
export type Line = z.infer<typeof lineSchema>

const entrySchema = z.object({
    at: z.string(),
    mode: z.string(),
    /** Null until it has been written. */
    summary: z.string().nullable(),
    /** True once an agent has copied the call into the knowledge base. */
    saved: z.boolean().default(false)
})
type Entry = z.infer<typeof entrySchema>

export type Memory = Entry & {
    id: string
    /** The words themselves, only while there is no summary. */
    lines: Line[]
}

const INDEX = "lab:wake-call:memory"
const wordsKey = (id: string) => `lab:wake-call:words:${id}`
const claimKey = (id: string) => `lab:wake-call:summarizing:${id}`

const KEPT_DAYS = 7
const KEPT_SECONDS = KEPT_DAYS * 24 * 60 * 60
const KEPT_CALLS = 10
const NOTHING = "Nothing new."

/** Keeps the conversation as it stands at the start of a turn. */
export const hear = async (
    call: { id: string; at: string; mode: string },
    turn: number,
    lines: Line[]
): Promise<void> => {
    if (!lines.some(line => line.role === "user")) return
    const entry: Entry = { at: call.at, mode: call.mode, summary: null, saved: false }
    await Promise.all([
        redis().hset(wordsKey(call.id), { heard: { turn, lines } }),
        redis().hsetnx(INDEX, call.id, entry)
    ])
    await redis().expire(wordsKey(call.id), KEPT_SECONDS)
}

/** Keeps what the caller answered, which only reaches us again if he speaks once more. */
export const replied = async (id: string, turn: number, text: string): Promise<void> => {
    await redis().hset(wordsKey(id), { reply: { turn, text } })
}

const heardSchema = z.object({ turn: z.number(), lines: z.array(lineSchema) })
const replySchema = z.object({ turn: z.number(), text: z.string() })

export const joinLines = (stored: Record<string, unknown> | null): Line[] => {
    const heard = heardSchema.safeParse(stored?.heard)
    if (!heard.success) return []
    const reply = replySchema.safeParse(stored?.reply)
    return reply.success && reply.data.turn === heard.data.turn
        ? [...heard.data.lines, { role: "assistant", content: reply.data.text }]
        : heard.data.lines
}

export const readWords = async (id: string): Promise<Line[]> =>
    joinLines(await redis().hgetall<Record<string, unknown>>(wordsKey(id)))

const readIndex = async (): Promise<(Entry & { id: string })[]> => {
    const oldest = new Date(Date.now() - KEPT_SECONDS * 1000).toISOString()
    return Object.entries((await redis().hgetall<Record<string, unknown>>(INDEX)) ?? {})
        .map(([id, entry]) => ({ id, ...entrySchema.parse(entry) }))
        .filter(entry => entry.at > oldest)
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-KEPT_CALLS)
}

/** Recent calls, oldest first, except the one under way. One request when all are summarized. */
export const recall = async (currentId?: string): Promise<Memory[]> =>
    Promise.all(
        (await readIndex())
            .filter(entry => entry.id !== currentId)
            .map(async entry => ({
                ...entry,
                lines: entry.summary === null ? await readWords(entry.id) : []
            }))
    )

const script = (lines: readonly Line[]): string =>
    lines.map(line => `${line.role === "user" ? "Him" : "Caller"}: ${line.content}`).join("\n")

/** Recent calls as the caller reads them. Empty when there is nothing to carry over. */
export const describeMemories = (memories: readonly Memory[], timeZone: string): string => {
    const told = memories.flatMap(memory => {
        const what = memory.summary ?? script(memory.lines)
        if (what === "" || what === NOTHING) return []
        const when = formatLocal(new Date(memory.at), timeZone)
        return [
            `${when}, ${memory.mode} call${memory.saved ? " (since added to your notes)" : ""}:\n${what}`
        ]
    })
    if (told.length === 0) return ""
    return `What was said on your recent calls with him, oldest first. You remember these. Where they disagree with your notes on his work, or with an older call, the newest call is right, except for calls already added to your notes, where the notes are right. Do not recap them unless he asks, and never ask him for something he already told you here.\n\n${told.join("\n\n")}`
}

const SUMMARY_TIMEOUT_MS = 40_000
const BRIEF_WORDS = 40

export const isBrief = (lines: readonly Line[]): boolean =>
    lines
        .filter(line => line.role === "user")
        .flatMap(line => line.content.split(/\s+/))
        .filter(Boolean).length < BRIEF_WORDS

/** Writes a finished call's summary. Safe to ask for more than once. */
export const summarizeCall = async (
    config: Pick<WakeConfig, "briefModel" | "timeZone">,
    id: string
): Promise<void> => {
    const entry = entrySchema.safeParse(await redis().hget(INDEX, id))
    if (!entry.success || entry.data.summary !== null) return
    const claimed = await redis().set(claimKey(id), 1, { nx: true, ex: 60 })
    if (claimed === null) return
    const startedAt = Date.now()
    try {
        const lines = await readWords(id)
        //  Offered only for a few words: a fast model once wrote off a 14 minute call this way.
        const brief = isBrief(lines)
        const { text } = await generateText({
            model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
                config.briefModel
            ),
            abortSignal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
            system: `You write the notes a caller keeps after a phone call, so the next call carries on from it. Plain short sentences, no markdown, under 120 words for a short call and at most 250 for a long one.

Keep, in this order: what he decided or plans to do and when, what he said is dropped, wrong, or out of date, how he wants the calls to go if he said so, what he was thinking through and where he left it, and anything left open.

Only what he said or clearly agreed to counts; the caller's own claims do not. His words are speech-to-text, so read past misheard words. Turn "tomorrow" and "tonight" into dates; before 5 a.m. he has not slept yet, so "tomorrow" means the daytime of that same date. Call him "he". Never add anything that was not said, guess at his mood or habits, or repeat the date of the call. Ideas and arguments he worked through count even when he decided nothing.${brief ? ` If nothing is worth carrying over, reply with exactly: ${NOTHING}` : ""}`,
            prompt: `The call was on ${formatLocal(new Date(entry.data.at), config.timeZone)}.\n\n${script(lines)}`
        })
        const summary = text.trim()
        if (summary === "") throw new Error("The summary came back empty")
        //  Read again: an agent may have marked the call as saved meanwhile.
        const latest = entrySchema.parse(await redis().hget(INDEX, id))
        await redis().hset(INDEX, { [id]: { ...latest, summary } })
        log("wake-call.remembered", { lines: lines.length, ms: Date.now() - startedAt })
    } catch (error) {
        //  The words stay in use, and the next call tries again.
        log("wake-call.remember-failed", { error: describeError(error) })
    } finally {
        await redis().del(claimKey(id))
    }
}

/** Summarizes any earlier call still without one, and lets go of old ones. */
export const catchUp = async (
    config: Pick<WakeConfig, "briefModel" | "timeZone">,
    currentId?: string
): Promise<void> => {
    const kept = await readIndex()
    await Promise.all(
        kept
            .filter(entry => entry.summary === null && entry.id !== currentId)
            .map(entry => summarizeCall(config, entry.id))
    )
    const keep = new Set([...kept.map(entry => entry.id), currentId])
    const stale = ((await redis().hkeys(INDEX)) ?? []).filter(id => !keep.has(id))
    if (stale.length > 0) await redis().hdel(INDEX, ...stale)
}

/** A machine answered: what it said is not a conversation. */
export const forget = async (id: string): Promise<void> => {
    await Promise.all([redis().hdel(INDEX, id), redis().del(wordsKey(id))])
}

/** The call is in the knowledge base now, which takes over as the better record. */
export const markSaved = async (id: string): Promise<void> => {
    const entry = entrySchema.safeParse(await redis().hget(INDEX, id))
    if (entry.success) await redis().hset(INDEX, { [id]: { ...entry.data, saved: true } })
}

/** Recent calls the knowledge base does not hold yet, whole, for searching mid-call. */
export const unsavedCalls = async (timeZone: string): Promise<{ path: string; text: string }[]> => {
    const entries = (await readIndex()).filter(entry => !entry.saved)
    return Promise.all(
        entries.map(async entry => ({
            path: `sources/calls/recent-${entry.at}.md`,
            text: `Phone call, ${formatLocal(new Date(entry.at), timeZone)}\n\n${script(await readWords(entry.id)).replaceAll("\n", "\n\n")}`
        }))
    )
}
