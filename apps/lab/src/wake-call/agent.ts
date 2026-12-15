import { randomUUID } from "node:crypto"
import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { waitUntil } from "@vercel/functions"
import { hasToolCall, isStepCount, type StopCondition, ToolLoopAgent, tool } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { scheduleCallback } from "./calls.ts"
import { buildInstructions } from "./persona.ts"
import { research } from "./research.ts"
import { type CallSession, modeSchema, setDone, setPlan, writeLookup } from "./session.ts"
import { recordWake, type WakeConfig } from "./store.ts"
import { formatLocal, parseWhen } from "./time.ts"

const DAY = 24 * 60 * 60 * 1000

/**
 * The tools of a call. `end_call` has no executor on purpose: the loop stops on it and the
 * call is handed to ElevenLabs' own end_call system tool, which hangs up once the spoken text ends.
 */
const callTools = (config: WakeConfig, now: Date, session: CallSession) => {
    let searching = false
    //  Without a phone behind it, a conversation must not book calls or log a morning.
    const isRehearsal = session.callSid === null
    return {
        look_up: tool({
            description:
                "Search his knowledge base in the background for one specific question. Returns at once; the answer reaches you on a later turn.",
            inputSchema: z.object({
                question: z
                    .string()
                    .describe(
                        "The full question, with any context from the call it needs to stand alone."
                    )
            }),
            execute: async ({ question }) => {
                if (searching) return "One search per turn. The first is already running."
                searching = true
                const id = randomUUID()
                const startedAt = new Date().toISOString()
                await writeLookup(session.id, { id, question, startedAt, shared: false })
                //  Not awaited: the call carries on, and the platform keeps the search alive.
                waitUntil(
                    research(config, question)
                        .catch((error: unknown) => {
                            log("wake-call.research-failed", { error: describeError(error) })
                            return null
                        })
                        .then(answer =>
                            writeLookup(session.id, {
                                id,
                                question,
                                startedAt,
                                answer,
                                shared: false
                            })
                        )
                )
                return "Searching in the background. Carry on with the conversation."
            }
        }),
        confirm_awake: tool({
            description:
                "Record that he is out of bed, with the plan he committed to for the next thirty minutes.",
            inputSchema: z.object({
                plan: z
                    .string()
                    .describe("His plan in his words: coffee, light, run, first work block.")
            }),
            execute: async ({ plan }) => {
                await setPlan(session.id, plan)
                if (!isRehearsal) await recordWake(plan)
                return "Recorded."
            }
        }),
        schedule_callback: tool({
            description: "Schedule the next call to him, at a time he named.",
            inputSchema: z.object({
                at: z
                    .string()
                    .describe(
                        "ISO 8601 time with the current offset, for example 2026-12-14T09:00:00-06:00."
                    ),
                reason: z.string().describe("What the call is for, in a few words."),
                mode: modeSchema.describe("morning to get him out of bed, koa for anything else.")
            }),
            execute: async ({ at, reason, mode }) => {
                const when = parseWhen(at, now, config.timeZone)
                const delta = when.getTime() - Date.now()
                if (delta <= 0)
                    return `That time is in the past. It is ${formatLocal(now, config.timeZone)}.`
                if (delta > DAY)
                    return "That is more than a day away. Pick a time within the next day."
                if (!isRehearsal) await scheduleCallback(when, { reason, mode, attempt: 1 })
                await setDone(session.id)
                return `Scheduled for ${formatLocal(when, config.timeZone)}.`
            }
        }),
        end_call: tool({
            description: "Hang up. Say the farewell as normal speech first, then call this.",
            inputSchema: z.object({
                reason: z.string().describe("Why the call is ending, in three words or fewer."),
                outcome: z
                    .enum(["done", "voicemail"])
                    .describe("voicemail when a machine answered, otherwise done."),
                message: z
                    .string()
                    .describe(
                        "The farewell, one short sentence. Spoken only if you said nothing this turn."
                    )
            }),
            //  Never produced here; declared so a tool without an executor still types as part of a ToolSet.
            outputSchema: z.string()
        })
    }
}

/** Tools that need no follow-up once he has been answered; another step would talk twice. */
const QUIET_TOOLS: readonly string[] = ["confirm_awake", "look_up"]

const spokeAlready: StopCondition<ReturnType<typeof callTools>> = ({ steps }) => {
    const last = steps.at(-1)
    return (
        last !== undefined &&
        last.text.trim() !== "" &&
        last.toolCalls.every(call => QUIET_TOOLS.includes(call.toolName))
    )
}

/**
 * The agent for one turn. ElevenLabs sends back only what was said, not which tools ran, so what
 * already happened on the call (a recorded plan, searches) comes from the session.
 */
export const createCallAgent = (
    config: WakeConfig,
    now: Date,
    session: CallSession,
    { silent, recent }: { silent: boolean; recent: string }
) =>
    new ToolLoopAgent({
        model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
            config.llmModel,
            { reasoning: { effort: config.reasoning } }
        ),
        instructions: buildInstructions(config, now, session, recent),
        tools: callTools(config, now, session),
        activeTools:
            session.request.mode === "morning" && session.plan === null
                ? ["confirm_awake", "look_up", "schedule_callback", "end_call"]
                : session.request.mode === "koa" && silent
                  ? //  Going quiet is not a goodbye. A dead line is hung up after 90 seconds.
                    ["look_up", "schedule_callback"]
                  : ["look_up", "schedule_callback", "end_call"],
        stopWhen: [isStepCount(5), hasToolCall("end_call"), spokeAlready]
    })
