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
    attempt: z.number().int().min(1).default(1),
    /** Calls in a row he did not pick up. Answering one starts the count again. */
    misses: z.number().int().min(0).optional(),
    /** The ring chain this call belongs to: one chain rings at a time. */
    chain: z.string().optional(),
    /** When the call was booked, which is about when he went to sleep. Unknown for daily calls. */
    bookedAt: z.string().optional()
})
export type CallRequest = z.infer<typeof requestSchema>
export const parseCallRequest = (value: unknown): CallRequest => requestSchema.parse(value)

export const wantsRedial = (request: CallRequest): boolean =>
    request.redial ?? request.mode === "morning"

/** Hours since the call was booked, which is about how long he slept; null when unknown. */
export const sleptHours = (request: Pick<CallRequest, "bookedAt">, now: Date): number | null =>
    request.bookedAt === undefined
        ? null
        : (now.getTime() - Date.parse(request.bookedAt)) / 3_600_000

/**
 * He may ask for more sleep only when he has had less than enough. Unknown counts as enough: he
 * set the time himself, and the point is not to renegotiate it from bed.
 */
export const mayRest = (
    request: Pick<CallRequest, "bookedAt">,
    config: { minSleepHours: number },
    now: Date
): boolean => {
    const slept = sleptHours(request, now)
    return slept !== null && slept < config.minSleepHours
}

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
    /**
     * True once the caller booked the next call or let him go for a real reason. On a Koa call, a
     * goodbye also counts; on a morning call without a plan, hanging up only rings him back.
     */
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
export const isDone = (stored: Record<string, unknown>, mode: CallMode): boolean =>
    stored.done !== undefined ||
    (mode === "koa" &&
        stored.goodbyeTurn !== undefined &&
        Number(stored.goodbyeTurn) === Number(stored.turn ?? 0))

export const readSession = async (id: string): Promise<CallSession | null> => {
    const stored = await redis().hgetall<Record<string, unknown>>(key(id))
    if (stored === null) return null
    const request = requestSchema.parse(stored.request)
    return {
        id,
        request,
        brief: briefSchema.parse(stored.brief),
        startedAt:
            typeof stored.startedAt === "string" ? stored.startedAt : new Date().toISOString(),
        callSid: typeof stored.callSid === "string" ? stored.callSid : null,
        plan: stored.plan === undefined ? null : String(stored.plan),
        done: isDone(stored, request.mode),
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

/** He talked to the caller on this call, so it was not a miss. */
export const wasAnswered = (session: Pick<CallSession, "turn" | "machine">): boolean =>
    session.turn > 0 && !session.machine

/** Calls in a row he has not picked up, counting this one. */
export const missesAfter = (session: Pick<CallSession, "request" | "turn" | "machine">): number =>
    wasAnswered(session) ? 0 : (session.request.misses ?? 0) + 1

/**
 * What to do about a call that was placed. A hang-up, voicemail, or no answer all leave the call
 * finished without a plan and without the caller letting him go, and all mean: ring again. It
 * gives up after `maxAttempts` misses in a row, or `maxCalls` calls in all.
 */
export const afterCall = (
    session: Pick<CallSession, "request" | "brief" | "plan" | "done" | "turn" | "machine">,
    twilioStatus: string,
    limits: { maxAttempts: number; maxCalls: number; stoppedAt: string | null }
): "wait" | "stop" | "redial" => {
    if (!wantsRedial(session.request) || session.done || session.plan !== null) return "stop"
    if (limits.stoppedAt !== null && limits.stoppedAt > session.brief.at) return "stop"
    if (["queued", "initiated", "ringing", "in-progress"].includes(twilioStatus)) return "wait"
    if (session.request.attempt >= limits.maxCalls) return "stop"
    return missesAfter(session) >= limits.maxAttempts ? "stop" : "redial"
}

const CHAIN = "lab:wake-call:chain"
/** Long enough to outlast any gap between two calls of a chain; refreshed on every ring. */
const CHAIN_SECONDS = 15 * 60

/**
 * Starts a ring chain, unless one is already ringing him: two schedules at the same time, or a
 * call booked twice, once rang him from two chains at once. Returns the new chain's id, or null.
 */
export const startChain = async (): Promise<string | null> => {
    const chain = crypto.randomUUID()
    const fresh = await redis().set(CHAIN, chain, { nx: true, ex: CHAIN_SECONDS })
    return fresh === null ? null : chain
}

/**
 * True while this chain is the one ringing him, and keeps it so. A hold that lapsed during a long
 * call is taken back, unless another chain started meanwhile.
 */
export const holdChain = async (chain: string | undefined): Promise<boolean> => {
    if (chain === undefined) return false
    const holder = await redis().get<string>(CHAIN)
    if (holder === null)
        return (await redis().set(CHAIN, chain, { nx: true, ex: CHAIN_SECONDS })) !== null
    if (holder !== chain) return false
    await redis().expire(CHAIN, CHAIN_SECONDS)
    return true
}

/** Ends a chain, so the next scheduled call can ring. Another chain's hold is left alone. */
export const endChain = async (chain: string | undefined): Promise<void> => {
    if (chain !== undefined && (await redis().get<string>(CHAIN)) === chain)
        await redis().del(CHAIN)
}

/** Clears whatever chain is ringing, for `call stop`. */
export const clearChain = () => redis().del(CHAIN)
