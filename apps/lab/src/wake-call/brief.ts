import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { generateText, Output } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { loadKnowledge } from "./knowledge.ts"
import { describeMemories, recall } from "./memory.ts"
import { PLAIN_SPEECH } from "./persona.ts"
import type { CallRequest } from "./session.ts"
import { listBriefs, readDigest, type WakeBrief, type WakeConfig, writeBrief } from "./store.ts"
import { formatLocal } from "./time.ts"

/** Generous, because nobody is on the line yet; bounded, because the phone must still ring. */
const BRIEF_TIMEOUT_MS = 40_000

const generatedSchema = z.object({
    opener: z.string().describe("The first words he hears. One or two short spoken sentences."),
    mood: z.string().describe("The caller's mood today, in a few words."),
    angles: z
        .array(z.string())
        .describe(
            "Three different points to work into the call, as notes, not lines to read out. On a wake-up call, each is a hook: a question about his work he will want to think about or argue with, an idea or open decision from his notes, or something today he is looking forward to."
        ),
    comebacks: z
        .array(z.string())
        .describe(
            "Five different opening lines for ringing him again after he missed, declined, or hung up on the last call. Short. Do not say which of those happened. On a wake-up call, each opens with a different hook, a question or something interesting, never just an order to get up."
        )
})

/** For when he rings us: no planning, so the phone is answered at once. */
const GREETINGS = [
    "Hey, what's up?",
    "Hey man, what's going on?",
    "Yo, what's up?",
    "Hey. What's on your mind?"
]

export const answerBrief = async (): Promise<WakeBrief> => ({
    at: new Date().toISOString(),
    opener: GREETINGS[Math.floor(Math.random() * GREETINGS.length)] ?? "Hey.",
    mood: "",
    angles: [],
    comebacks: [],
    knowledge: (await readDigest())?.text ?? ""
})

const COMEBACKS = [
    "Me again. Quick question, and you have to be standing to answer it.",
    "Okay, new deal. Sit up and tell me the first thing you're building today.",
    "Still here. What's the one thing you'd be mad about not getting done today?"
]

/** The same plan with a new first line. The time stays, so `call stop` covers the whole chain. */
export const comebackBrief = (brief: WakeBrief, attempt: number): WakeBrief => {
    const lines = brief.comebacks.length > 0 ? brief.comebacks : COMEBACKS
    return { ...brief, opener: lines[(attempt - 2) % lines.length] ?? brief.opener }
}

/**
 * Plans one call before it is dialed, so no two sound the same and nothing slow happens on the
 * line. Earlier briefs are shown so they are not repeated. If planning fails the call still goes
 * out with the configured opening line: waking him matters more than variety.
 */
export const prepareBrief = async (
    config: WakeConfig,
    { mode, reason }: CallRequest
): Promise<WakeBrief> => {
    const morning = mode === "morning"
    const now = new Date()
    const knowledge = await loadKnowledge(config)
    const plain: WakeBrief = {
        mode,
        at: now.toISOString(),
        opener: morning ? config.firstMessage : "Hey. What's on your mind?",
        mood: "",
        angles: [],
        comebacks: [],
        knowledge
    }
    let brief = plain
    try {
        //  Only calls of the same kind: shown Koa's openers, the morning call opened as Koa.
        const earlier = (await listBriefs(20)).filter(past => past.mode === mode).slice(0, 8)
        const recent = describeMemories(await recall(), config.timeZone)
        const { output } = await generateText({
            model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
                config.briefModel
            ),
            output: Output.object({ schema: generatedSchema }),
            abortSignal: AbortSignal.timeout(BRIEF_TIMEOUT_MS),
            system: `You plan ${morning ? "a personal wake-up phone call. He is asleep in bed and the call has to get him up, whatever the clock says. Orders repeated every morning stop working on him, so the opener wakes his mind first: a hook from his work that he will want to answer, with getting up worked in. The caller has no name: never say Koa, and do not mention that he booked or asked for the call" : "the start of an open phone conversation; the opener is a short, casual hello that says why you are calling if there is a reason, and the angles are things worth raising if he has nothing in mind. Do not mention the time of day or sleep"}. The caller:\n\n${morning ? config.persona : config.koaPersona}\n\n${PLAIN_SPEECH}\n\nWrite for the ear: no markdown, no emoji. Be specific to today. Use only facts given here, and never work out a number of days.`,
            prompt: [
                `It is ${formatLocal(now, config.timeZone)}. Why this call is happening: ${reason}.`,
                `About him:\n${config.context.trim() || "Nothing provided."}`,
                `Where his work stands:\n${knowledge || "Unknown today."}`,
                ...(recent === "" ? [] : [recent]),
                earlier.length === 0
                    ? "This is the first call."
                    : `How recent calls opened, newest first. Do not reuse their openers, jokes, images, or angles:\n${earlier
                          .map(past => `- "${past.opener}" / ${past.angles.join(" / ")}`)
                          .join("\n")}`
            ].join("\n\n")
        })
        brief = { mode, at: now.toISOString(), ...output, knowledge }
    } catch (error) {
        log("wake-call.brief-failed", { error: describeError(error) })
    }
    await writeBrief(brief)
    log("wake-call.brief", { planned: brief !== plain, ms: Date.now() - now.getTime() })
    return brief
}
