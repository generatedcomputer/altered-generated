import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { generateText, Output } from "ai"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { loadKnowledge } from "./knowledge.ts"
import type { CallRequest } from "./session.ts"
import { listBriefs, type WakeBrief, type WakeConfig, writeBrief } from "./store.ts"
import { formatLocal } from "./time.ts"

/** Generous, because nobody is on the line yet; bounded, because the phone must still ring. */
const BRIEF_TIMEOUT_MS = 40_000

const generatedSchema = z.object({
    opener: z.string().describe("The first words he hears. One or two short spoken sentences."),
    mood: z.string().describe("The caller's mood today, in a few words."),
    angles: z
        .array(z.string())
        .describe("Three different points to work into the call, as notes, not lines to read out.")
})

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
        at: now.toISOString(),
        opener: morning ? config.firstMessage : "Hey. What's on your mind?",
        mood: "",
        angles: [],
        knowledge
    }
    let brief = plain
    try {
        const earlier = await listBriefs(8)
        const { output } = await generateText({
            model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
                config.briefModel
            ),
            output: Output.object({ schema: generatedSchema }),
            abortSignal: AbortSignal.timeout(BRIEF_TIMEOUT_MS),
            system: `You plan ${morning ? "a personal wake-up phone call" : "the start of an open phone conversation; the opener is a short, casual greeting and the angles are things worth raising if he has nothing in mind"}. The caller:\n\n${morning ? config.persona : config.koaPersona}\n\nWrite for the ear: no markdown, no emoji. Be specific to today. Use only facts given here, and never work out a number of days.`,
            prompt: [
                `It is ${formatLocal(now, config.timeZone)}. Why this call is happening: ${reason}.`,
                `About him:\n${config.context.trim() || "Nothing provided."}`,
                `Where his work stands:\n${knowledge || "Unknown today."}`,
                earlier.length === 0
                    ? "This is the first call."
                    : `Recent calls, newest first. Do not reuse their openers, jokes, images, or angles:\n${earlier
                          .map(past => `- "${past.opener}" / ${past.angles.join(" / ")}`)
                          .join("\n")}`
            ].join("\n\n")
        })
        brief = { at: now.toISOString(), ...output, knowledge }
    } catch (error) {
        log("wake-call.brief-failed", { error: describeError(error) })
    }
    await writeBrief(brief)
    log("wake-call.brief", { planned: brief !== plain, ms: Date.now() - now.getTime() })
    return brief
}
