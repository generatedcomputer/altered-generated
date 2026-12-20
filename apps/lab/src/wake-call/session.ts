import { z } from "zod"
import { redis } from "../redis.ts"
import { briefSchema, type WakeBrief } from "./store.ts"

/**
 * One phone call. Its id is a random secret handed to ElevenLabs when we dial and returned with
 * every turn, so the conversation endpoint only talks on calls this server started itself.
 */
export const modeSchema = z.enum(["morning", "koa"])
export type CallMode = z.infer<typeof modeSchema>

export const lookupSchema = z.object({
    question: z.string(),
    startedAt: z.string(),
    /** Absent while the search runs; null when it failed. */
    answer: z.string().nullable().optional(),
    /** True once the caller has brought it into the conversation. */
    shared: z.boolean().default(false)
})
export type Lookup = z.infer<typeof lookupSchema> & { id: string }

const requestSchema = z.object({
    /** Why this call is happening, in words the caller can use. */
    reason: z.string().default("scheduled"),
    mode: modeSchema.default("morning"),
    /** Ring again until he is up. On for mornings unless turned off. */
    redial: z.boolean().optional(),
    attempt: z.number().int().min(1).default(1)
})
export type CallRequest = z.infer<typeof requestSchema>
export const parseCallRequest = (value: unknown): CallRequest => requestSchema.parse(value)

export const wantsRedial = (request: CallRequest): boolean =>
    request.redial ?? request.mode === "morning"

const earlierSchema = z.array(
    z.object({ role: z.enum(["user", "assistant"]), content: z.string() })
)
export type EarlierLine = z.infer<typeof earlierSchema>[number]

export type CallSession = {
    id: string
    request: CallRequest
    brief: WakeBrief
    callSid: string | null
    /** When it was dialed, or answered if he rang us. */
    startedAt: string
    /** The plan he confirmed, once he is up. */
    plan: string | null
    /** True once the caller itself ended the call, or booked the next one. */
    done: boolean
    lookups: Lookup[]
    /** True once his letter's link was texted on this call. */
    letterStarted: boolean
    /** The turn on which the caller said it would play the letter. */
    letterTurn: number | null
    /** True once a voicemail was recognised. */
    machine: boolean
    /** What was said on the call this one resumes. */
    earlier: EarlierLine[]
    /** How many turns the caller has taken. */
    turn: number
}

const DAY_SECONDS = 24 * 60 * 60
const LOOKUP = "lookup:"
const key = (id: string) => `lab:wake-call:session:${id}`
const callKey = (callSid: string) => `lab:wake-call:call:${callSid}`

export const createSession = async (
    request: CallRequest,
    brief: WakeBrief,
    earlier: EarlierLine[] = []
): Promise<string> => {
    const id = crypto.randomUUID()
    await redis().hset(key(id), {
        request,
        brief,
        earlier,
        startedAt: new Date().toISOString()
    })
    await redis().expire(key(id), DAY_SECONDS)
    return id
}

/**
 * The caller booked the next call, or its goodbye was the last thing said. If he talked over the
 * goodbye the call carried on, so a later turn cancels it.
 */
export const isDone = (stored: Record<string, unknown>): boolean =>
    stored.done !== undefined ||
    (stored.goodbyeTurn !== undefined && Number(stored.goodbyeTurn) === Number(stored.turn ?? 0))

export const readSession = async (id: string): Promise<CallSession | null> => {
    const stored = await redis().hgetall<Record<string, unknown>>(key(id))
    if (stored === null) return null
    return {
        id,
        request: requestSchema.parse(stored.request),
        brief: briefSchema.parse(stored.brief),
        startedAt:
            typeof stored.startedAt === "string" ? stored.startedAt : new Date().toISOString(),
        callSid: typeof stored.callSid === "string" ? stored.callSid : null,
        plan: stored.plan === undefined ? null : String(stored.plan),
        done: isDone(stored),
        machine: stored.machine !== undefined,
        letterStarted: stored.letterStarted !== undefined,
        letterTurn: stored.letterTurn === undefined ? null : Number(stored.letterTurn),
        earlier: earlierSchema.parse(stored.earlier ?? []),
        turn: Number(stored.turn ?? 0),
        lookups: Object.entries(stored)
            .filter(([field]) => field.startsWith(LOOKUP))
            .map(([field, value]) => ({
                id: field.slice(LOOKUP.length),
                ...lookupSchema.parse(value)
            }))
            .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    }
}

/** Ties a session to its Twilio call, which is all Twilio's reports name. */
export const setCallSid = async (id: string, callSid: string): Promise<void> => {
    await redis().hset(key(id), { callSid })
    await redis().set(callKey(callSid), id, { ex: DAY_SECONDS })
}

export const readSessionByCall = async (callSid: string): Promise<CallSession | null> => {
    const id = await redis().get<string>(callKey(callSid))
    return id === null ? null : readSession(id)
}

/** Starts a turn and returns its number. Anything an older turn still meant to say is stale. */
export const beginTurn = (id: string) => redis().hincrby(key(id), "turn", 1)

/** True for the first to ask, so one finished call is never rung back twice. */
export const claimRedial = async (id: string): Promise<boolean> =>
    (await redis().hsetnx(key(id), "redialed", 1)) === 1
export const releaseRedial = (id: string) => redis().hdel(key(id), "redialed")

export const setPlan = (id: string, plan: string) => redis().hset(key(id), { plan })
export const setDone = (id: string) => redis().hset(key(id), { done: 1 })
export const setLetterStarted = (id: string) => redis().hset(key(id), { letterStarted: 1 })
export const setLetterTurn = (id: string, turn: number) =>
    redis().hset(key(id), { letterTurn: turn })

/** It said it would play the letter, and nothing was said after: the agent left to play it. */
export const playsLetter = (session: Pick<CallSession, "letterTurn" | "turn">): boolean =>
    session.letterTurn !== null && session.letterTurn === session.turn

export const setMachine = (id: string) => redis().hset(key(id), { machine: 1 })
export const setGoodbye = (id: string, turn: number) => redis().hset(key(id), { goodbyeTurn: turn })
export const writeLookup = (sessionId: string, { id, ...lookup }: Lookup) =>
    redis().hset(key(sessionId), { [`${LOOKUP}${id}`]: lookup })

/** Searches that ended, with or without an answer, and that he has not heard about yet. */
export const freshLookups = (session: Pick<CallSession, "lookups">, now: number): Lookup[] =>
    session.lookups.filter(lookup => !lookup.shared && !isPending(lookup, now))

/** A search that outlives this is treated as failed, so the caller never waits on a dead one. */
const LOOKUP_LIMIT_MS = 75_000

export const isPending = (lookup: Lookup, now: number): boolean =>
    lookup.answer === undefined && now - Date.parse(lookup.startedAt) < LOOKUP_LIMIT_MS

const STOP = "lab:wake-call:stop"

/** Stops every redial chain that started before now. */
export const stopRedials = () => redis().set(STOP, new Date().toISOString())
export const readStop = () => redis().get<string>(STOP)

/**
 * What to do about a call that was placed. A hang-up, voicemail, or no answer all leave the call
 * finished without a plan and without the caller having ended it, and all mean: ring again.
 */
export const afterCall = (
    session: Pick<CallSession, "request" | "brief" | "plan" | "done">,
    twilioStatus: string,
    limits: { maxAttempts: number; stoppedAt: string | null }
): "wait" | "stop" | "redial" => {
    if (!wantsRedial(session.request) || session.done || session.plan !== null) return "stop"
    if (limits.stoppedAt !== null && limits.stoppedAt > session.brief.at) return "stop"
    if (["queued", "initiated", "ringing", "in-progress"].includes(twilioStatus)) return "wait"
    return session.request.attempt >= limits.maxAttempts ? "stop" : "redial"
}
