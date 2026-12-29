import { randomUUID } from "node:crypto"
import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { waitUntil } from "@vercel/functions"
import { hasToolCall, isStepCount, type StopCondition, ToolLoopAgent, tool } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { cancelAlarm, describeAlarms, listAlarms, setAlarm } from "./alarms.ts"
import { scheduleCallback } from "./calls.ts"
import { hasLetter, textLetterLink } from "./letter.ts"
import { buildInstructions } from "./persona.ts"
import { research } from "./research.ts"
import {
    type CallSession,
    mayRest,
    modeSchema,
    setDone,
    setLetterStarted,
    setPlan,
    writeLookup
} from "./session.ts"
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
    const startLetter = async (): Promise<boolean> => {
        const texted = isRehearsal || (await textLetterLink(new Date()))
        await setLetterStarted(session.id)
        return texted
    }
    const whenSchema = z
        .string()
        .describe(
            'Daily: "HH:mm" in his time, 24 hour. Once: an ISO time with the current offset, or "in 2h 30m".'
        )
    const repeatSchema = z.enum(["once", "daily"])
    return {
        text_letter: tool({
            description:
                "Text him the link to his letter, to read along. Use as soon as he asks for his letter.",
            inputSchema: z.object({}),
            execute: async () =>
                (await startLetter())
                    ? "Texted. Now ask if he is ready to listen."
                    : "The text failed. Tell him, and offer to play it anyway."
        }),
        play_letter: tool({
            description:
                "Play the recording of his letter, once he said he is ready. Say a short line first.",
            inputSchema: z.object({
                reason: z.string().describe("Three words or fewer."),
                message: z
                    .string()
                    .describe("A short line before it plays. Spoken only if you said nothing.")
            }),
            //  Never produced here: the call leaves the voice agent, and Twilio plays the file.
            outputSchema: z.string()
        }),
        list_alarms: tool({
            description: "See every call booked to him: one-offs and daily calls.",
            inputSchema: z.object({}),
            execute: async () => describeAlarms(await listAlarms(), new Date(), config.timeZone)
        }),
        set_alarm: tool({
            description: "Book a call to him, once or every day.",
            inputSchema: z.object({
                repeat: repeatSchema,
                at: whenSchema,
                mode: modeSchema.describe(
                    "morning: the wake-up call that rings until he is up. koa: a normal call."
                ),
                note: z.string().describe("What the call is for, in a few words.")
            }),
            execute: async alarm =>
                isRehearsal
                    ? "Booked (rehearsal, nothing was booked)."
                    : setAlarm(alarm, new Date(), config.timeZone)
        }),
        cancel_alarm: tool({
            description: "Cancel one booked call, named by when it rings.",
            inputSchema: z.object({ repeat: repeatSchema, at: whenSchema }),
            execute: async wanted =>
                isRehearsal
                    ? "Cancelled (rehearsal, nothing was cancelled)."
                    : cancelAlarm(wanted, new Date(), config.timeZone)
        }),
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
                if (!hasLetter(config) || session.letterStarted) return "Recorded."
                //  He is up, so the letter starts now: the link goes out without asking.
                const texted = await startLetter()
                return `Recorded. ${texted ? "His letter's link was just texted to him." : "Texting him his letter's link failed; it can still be played."} Tell him, and ask if he is ready to hear it.`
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
                //  The first booking stays the bedtime, so a callback cannot buy a second night.
                const { bookedAt } = session.request
                if (!isRehearsal)
                    await scheduleCallback(when, { reason, mode, attempt: 1, misses: 0, bookedAt })
                await setDone(session.id)
                return `Scheduled for ${formatLocal(when, config.timeZone)}.`
            }
        }),
        end_call: tool({
            description: "Hang up. Say the farewell as normal speech first, then call this.",
            inputSchema: z.object({
                reason: z.string().describe("Why the call is ending, in three words or fewer."),
                outcome: z
                    .enum(["done", "excused", "voicemail"])
                    .describe(
                        "voicemail when a machine answered; excused when he is up and has a real reason to go before the wake-up is finished; otherwise done."
                    ),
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

type CallTools = ReturnType<typeof callTools>

/**
 * Stops once the turn has said something and only quiet tools ran; another step would talk
 * twice. A tool whose result he should hear, like the alarms or a sent text, is not quiet.
 */
const spokeAlready =
    (quiet: readonly string[]): StopCondition<CallTools> =>
    ({ steps }) => {
        const last = steps.at(-1)
        return (
            last !== undefined &&
            last.text.trim() !== "" &&
            last.toolCalls.every(call => quiet.includes(call.toolName))
        )
    }

/** Which tools a turn may use, from what has already happened on the call. */
export const toolsFor = (
    session: Pick<CallSession, "request" | "plan" | "letterStarted">,
    { silent, letter, rest }: { silent: boolean; letter: boolean; rest: boolean }
): (keyof CallTools)[] => {
    //  Going quiet is not a goodbye in Koa mode. A dead line is hung up after 90 seconds.
    const ending: (keyof CallTools)[] = session.request.mode === "koa" && silent ? [] : ["end_call"]
    const playing: (keyof CallTools)[] = letter && session.letterStarted ? ["play_letter"] : []
    if (session.request.mode === "morning")
        return session.plan === null
            ? [
                  "confirm_awake",
                  "look_up",
                  //  A later call only while he is short on sleep: past that, it is not on offer.
                  ...(rest ? (["schedule_callback"] as const) : []),
                  "end_call"
              ]
            : ["look_up", "schedule_callback", ...playing, ...ending]
    return [
        "look_up",
        "list_alarms",
        "set_alarm",
        "cancel_alarm",
        ...(letter ? (["text_letter"] as const) : []),
        ...playing,
        ...ending
    ]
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
        activeTools: toolsFor(session, {
            silent,
            letter: hasLetter(config),
            rest: mayRest(session.request, config, now)
        }),
        stopWhen: [
            isStepCount(5),
            hasToolCall("end_call"),
            hasToolCall("play_letter"),
            //  With a letter to offer, confirming he is up is followed by telling him about it.
            spokeAlready(hasLetter(config) ? ["look_up"] : ["confirm_awake", "look_up"])
        ]
    })
