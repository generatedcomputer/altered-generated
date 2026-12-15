import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { hasToolCall, isStepCount, type StopCondition, ToolLoopAgent, tool } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { scheduleCallback } from "./calls.ts"
import { buildInstructions } from "./persona.ts"
import { recordWake, type WakeBrief, type WakeConfig } from "./store.ts"
import { formatLocal, parseWhen } from "./time.ts"

const DAY = 24 * 60 * 60 * 1000

/**
 * The tools of the wake call. `end_call` has no executor on purpose: the loop stops on it and the
 * call is handed to ElevenLabs' own end_call system tool, which hangs up once the spoken text ends.
 */
const wakeTools = (config: WakeConfig, now: Date) => ({
    confirm_awake: tool({
        description:
            "Record that he is out of bed, with the plan he committed to for the next thirty minutes.",
        inputSchema: z.object({
            plan: z
                .string()
                .describe("His plan in his words: coffee, light, run, first work block.")
        }),
        execute: async ({ plan }) => {
            await recordWake(plan)
            return "Recorded."
        }
    }),
    schedule_callback: tool({
        description:
            "Schedule the next wake call when he truly needs more sleep. Afterwards, tell him the time and end the call.",
        inputSchema: z.object({
            at: z
                .string()
                .describe(
                    "ISO 8601 time with the current offset, for example 2026-12-14T09:00:00-06:00."
                ),
            reason: z.string().describe("Why he is going back to sleep, in a few words.")
        }),
        execute: async ({ at, reason }) => {
            const when = parseWhen(at, now, config.timeZone)
            const delta = when.getTime() - Date.now()
            if (delta <= 0)
                return `That time is in the past. It is ${formatLocal(now, config.timeZone)}.`
            if (delta > DAY) return "That is more than a day away. Pick a time within the next day."
            await scheduleCallback(when, reason)
            return `Scheduled for ${formatLocal(when, config.timeZone)}.`
        }
    }),
    end_call: tool({
        description: "Hang up. Say the farewell as normal speech first, then call this.",
        inputSchema: z.object({
            reason: z.string().describe("Why the call is ending, in three words or fewer."),
            message: z
                .string()
                .describe(
                    "The farewell, one short sentence. Spoken only if you said nothing this turn."
                )
        }),
        //  Never produced here; declared so a tool without an executor still types as part of a ToolSet.
        outputSchema: z.string()
    })
})

/**
 * Recording his plan needs no follow-up once he has been answered; another step would only make
 * the caller talk twice.
 */
const recordedAfterSpeaking: StopCondition<ReturnType<typeof wakeTools>> = ({ steps }) => {
    const last = steps.at(-1)
    return (
        last !== undefined &&
        last.text.trim() !== "" &&
        last.toolCalls.every(call => call.toolName === "confirm_awake")
    )
}

/**
 * @param recordedPlan - The plan already recorded on this call. ElevenLabs sends back only what was
 * said, not which tools ran, so without this the model records it again instead of hanging up.
 */
export const createWakeAgent = (
    config: WakeConfig,
    now: Date,
    brief?: WakeBrief,
    recordedPlan?: string
) =>
    new ToolLoopAgent({
        model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
            config.llmModel,
            { reasoning: { effort: config.reasoning } }
        ),
        instructions: buildInstructions(config, now, brief, recordedPlan),
        tools: wakeTools(config, now),
        ...(recordedPlan === undefined ? {} : { activeTools: ["schedule_callback", "end_call"] }),
        stopWhen: [isStepCount(5), hasToolCall("end_call"), recordedAfterSpeaking]
    })
