import { z } from "zod"
import { redis } from "../redis.ts"
import { DEFAULT_KOA_PERSONA, DEFAULT_PERSONA } from "./persona.ts"

/** A stock voice. `pnpm lab voices` lists the account's voices to pick from. */
const ADAM = "pNInz6obpgDQGcFmaJgB"

/**
 * Everything a person may want to change about the wake call. It lives in Redis, so a deployed
 * server picks up a change on the next call without a redeploy. The CLI edits it.
 */
export const configSchema = z.object({
    /** OpenRouter model id for the agent loop. */
    llmModel: z.string().min(1),
    /** How long the model may think before it speaks. Every step up is silence on the line. */
    reasoning: z.enum(["none", "minimal", "low", "medium"]).default("minimal"),
    /** OpenRouter model id that plans each call before it is dialed. Slow is fine here. */
    briefModel: z.string().min(1).default("anthropic/claude-sonnet-5.5"),
    /** OpenRouter model id that reads the knowledge base: the summary and questions asked on a call. */
    researchModel: z.string().min(1).default("anthropic/claude-haiku-5.5"),
    /** How many morning calls in a row he may miss before it gives up. Picking up resets it. */
    maxAttempts: z.coerce.number().int().min(1).max(60).default(30),
    /** The most calls one morning chain places in all, answered or not. */
    maxCalls: z.coerce.number().int().min(1).max(200).default(80),
    /**
     * How long a morning call stays on the line while he is not up. Then it hangs up and rings
     * straight back, so the ringtone does the work its voice stopped doing.
     */
    stallMinutes: z.coerce.number().min(1).max(60).default(7),
    /**
     * Sleep that counts as enough: past this, measured from when the call was booked, the morning
     * call does not offer or accept a later call. Under it, he may ask for one.
     */
    minSleepHours: z.coerce.number().min(0).max(24).default(6),
    /** How long one call may run. Synced onto the ElevenLabs agent. */
    maxMinutes: z.coerce.number().int().min(5).max(120).default(120),
    /** Who answers in Koa mode, the general assistant. */
    koaPersona: z.string().min(1).default(DEFAULT_KOA_PERSONA),
    /** IANA zone used to read and speak times. */
    timeZone: z.string().min(1),
    /** Who the caller is and how they talk. Public-safe; the default lives in persona.ts. */
    persona: z.string().min(1),
    /** Private context (goals, routines). Set from a local file, never committed. */
    context: z.string(),
    /** ElevenLabs voice of the morning call, and the default. Synced onto the ElevenLabs agent. */
    voiceId: z.string().min(1),
    /** ElevenLabs voice of Koa mode. */
    koaVoiceId: z.string().min(1).default(ADAM),
    /** ElevenLabs TTS model. Synced onto the ElevenLabs agent. */
    ttsModel: z.string().min(1),
    /** His letter in the knowledge base (D404), texted as a page. Empty turns the letter off. */
    letterPath: z.string().default("letters/2026-12-20-alignment.md"),
    /** Its recording in the knowledge base, played on calls. Empty turns the letter off. */
    letterAudioPath: z.string().default("letters/2026-12-20-alignment.mp3"),
    /** The opening line when a call could not be planned. Synced onto the ElevenLabs agent. */
    firstMessage: z.string().min(1)
})

export type WakeConfig = z.infer<typeof configSchema>

/** The keys that live on the ElevenLabs agent as well, so a change must be synced there. */
export const AGENT_KEYS = ["voiceId", "ttsModel", "firstMessage", "llmModel", "maxMinutes"] as const

export const DEFAULT_CONFIG: WakeConfig = {
    //  Measured on the real prompt: thinking models pause 2 to 4 seconds once a call gets going.
    //  Sonnet 5.5 cannot turn thinking off; Sonnet 5 can, and starts speaking in about 0.6.
    llmModel: "anthropic/claude-sonnet-5",
    reasoning: "none",
    briefModel: "anthropic/claude-sonnet-5.5",
    researchModel: "anthropic/claude-haiku-5.5",
    maxAttempts: 30,
    maxCalls: 80,
    stallMinutes: 7,
    minSleepHours: 6,
    maxMinutes: 120,
    koaPersona: DEFAULT_KOA_PERSONA,
    timeZone: "America/Edmonton",
    persona: DEFAULT_PERSONA,
    context: "",
    voiceId: ADAM,
    koaVoiceId: ADAM,
    ttsModel: "eleven_v4_turbo",
    letterPath: "letters/2026-12-20-alignment.md",
    letterAudioPath: "letters/2026-12-20-alignment.mp3",
    firstMessage: "Get up. Feet on the floor. Now. Talk to me."
}

/** The ElevenLabs resources this feature created, recorded by the CLI's setup commands. */
const resourcesSchema = z.object({
    secretId: z.string().optional(),
    agentId: z.string().optional()
})

export type WakeResources = z.infer<typeof resourcesSchema>

const KEYS = {
    config: "lab:wake-call:config",
    resources: "lab:wake-call:resources",
    pending: "lab:wake-call:pending",
    dialed: (messageId: string) => `lab:wake-call:dialed:${messageId}`,
    signature: (signature: string) => `lab:wake-call:signature:${signature}`,
    briefs: "lab:wake-call:briefs",
    digest: "lab:wake-call:digest",
    wakeLog: "lab:wake-call:log"
}

export const readConfig = async (): Promise<WakeConfig> => {
    const stored = await redis().get(KEYS.config)
    if (stored === null) throw new Error("No wake-call config in Redis. Run: pnpm lab config init")
    return configSchema.parse(stored)
}

export const writeConfig = async (config: WakeConfig): Promise<void> => {
    await redis().set(KEYS.config, configSchema.parse(config))
}

/** The plan for one call, made just before it is dialed. */
export const briefSchema = z.object({
    mode: z.enum(["morning", "koa"]).optional(),
    at: z.string(),
    opener: z.string().min(1),
    mood: z.string(),
    angles: z.array(z.string()),
    /** Opening lines for ringing again, written ahead so a redial has nothing to wait for. */
    comebacks: z.array(z.string()).default([]),
    /** Where his work stands, from the knowledge base. Empty when it could not be read. */
    knowledge: z.string().default("")
})
export type WakeBrief = z.infer<typeof briefSchema>

/** The knowledge base summary, and the commit it was made from. */
const digestSchema = z.object({ sha: z.string(), text: z.string().min(1), at: z.string() })
export type KnowledgeDigest = z.infer<typeof digestSchema>

export const readDigest = async (): Promise<KnowledgeDigest | null> => {
    //  An unreadable digest counts as none: it is a cache, and must never stop a call.
    const stored = digestSchema.safeParse(await redis().get(KEYS.digest))
    return stored.success ? stored.data : null
}

export const writeDigest = async (digest: KnowledgeDigest): Promise<void> => {
    await redis().set(KEYS.digest, digest)
}

const KEPT_BRIEFS = 20

/** Remembers a call's plan so later calls can avoid repeating it. */
export const writeBrief = async (brief: WakeBrief): Promise<void> => {
    await redis().lpush(KEYS.briefs, { ...brief, knowledge: "" })
    await redis().ltrim(KEYS.briefs, 0, KEPT_BRIEFS - 1)
}

export const listBriefs = async (count: number): Promise<WakeBrief[]> =>
    (await redis().lrange(KEYS.briefs, 0, count - 1)).map(entry => briefSchema.parse(entry))

export const hasConfig = async (): Promise<boolean> => (await redis().exists(KEYS.config)) === 1

export const readResources = async (): Promise<WakeResources> =>
    resourcesSchema.parse((await redis().get(KEYS.resources)) ?? {})

export const writeResources = async (resources: WakeResources): Promise<void> => {
    await redis().set(KEYS.resources, resourcesSchema.parse(resources))
}

/** A one-off call waiting in QStash, keyed by QStash message id. */
const pendingSchema = z.object({ at: z.string(), reason: z.string(), mode: z.string().optional() })
export type PendingCall = z.infer<typeof pendingSchema> & { messageId: string }

export const addPending = async (
    messageId: string,
    at: Date,
    reason: string,
    mode: string
): Promise<void> => {
    await redis().hset(KEYS.pending, { [messageId]: { at: at.toISOString(), reason, mode } })
}

export const removePending = async (messageId: string): Promise<void> => {
    await redis().hdel(KEYS.pending, messageId)
}

export const listPending = async (): Promise<PendingCall[]> => {
    const all = (await redis().hgetall<Record<string, unknown>>(KEYS.pending)) ?? {}
    return Object.entries(all)
        .map(([messageId, value]) => ({ messageId, ...pendingSchema.parse(value) }))
        .sort((a, b) => a.at.localeCompare(b.at))
}

const SIX_MINUTES = 6 * 60

/**
 * Claims a QStash delivery once. Returns false for a replayed signature or a retried message
 * that already dialed, so one schedule never rings twice.
 */
export const claimDelivery = async (signature: string, messageId: string): Promise<boolean> => {
    const fresh = await redis().set(KEYS.signature(signature), 1, { nx: true, ex: SIX_MINUTES })
    if (fresh === null) return false
    const first = await redis().set(KEYS.dialed(messageId), 1, { nx: true, ex: 60 * 60 * 24 })
    return first !== null
}

export const releaseDelivery = async (messageId: string): Promise<void> => {
    await redis().del(KEYS.dialed(messageId))
}

/** What he committed to when he confirmed he was up. */
const wakeEntrySchema = z.object({ at: z.string(), plan: z.string() })
export type WakeEntry = z.infer<typeof wakeEntrySchema>

/** Records his plan once he is up. */
export const recordWake = async (plan: string): Promise<void> => {
    const entry: WakeEntry = { at: new Date().toISOString(), plan }
    await redis().lpush(KEYS.wakeLog, entry)
}

export const listWakes = async (count: number): Promise<WakeEntry[]> =>
    (await redis().lrange(KEYS.wakeLog, 0, count - 1)).map(entry => wakeEntrySchema.parse(entry))
