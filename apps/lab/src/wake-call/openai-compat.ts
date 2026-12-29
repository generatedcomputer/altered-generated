import type { TextStreamPart, ToolSet } from "ai"
import { z } from "zod"
import { describeError, log } from "../log.ts"

/**
 * The OpenAI Chat Completions shape that ElevenLabs speaks to a custom LLM, and back.
 * Only what the wake call needs: text turns in, streamed text and one tool call out.
 */

const contentSchema = z.union([
    z.string(),
    z.array(z.object({ type: z.string(), text: z.string().optional() })),
    z.null()
])

export const chatRequestSchema = z.object({
    messages: z.array(z.object({ role: z.string(), content: contentSchema.optional() }).loose()),
    /** What we attached when dialing. Absent on any call this server did not start. */
    elevenlabs_extra_body: z.object({ session: z.string() }).loose().optional()
})

/** One side of the conversation, in words alone. */
export type SpokenLine = { role: "user" | "assistant"; content: string }

const textOf = (content: z.infer<typeof contentSchema> | undefined): string =>
    typeof content === "string" ? content : (content ?? []).map(part => part.text ?? "").join("")

/**
 * The spoken history as model messages. ElevenLabs' system message is dropped (our server builds
 * the instructions), and tool bookkeeping is dropped because each turn's tools already ran here.
 */
export const toModelMessages = (
    messages: z.infer<typeof chatRequestSchema>["messages"]
): SpokenLine[] =>
    messages.flatMap((message): SpokenLine[] => {
        const text = textOf(message.content).trim()
        if (text === "") return []
        if (message.role === "user") return [{ role: "user", content: text }]
        if (message.role === "assistant") return [{ role: "assistant", content: text }]
        return []
    })

const encoder = new TextEncoder()

/**
 * Streams agent output as `chat.completion.chunk` server-sent events. A call to a tool without an
 * executor (end_call) is forwarded as an OpenAI tool call so ElevenLabs runs its system tool.
 */
export const toChatCompletionStream = <TOOLS extends ToolSet>(
    parts: AsyncIterable<TextStreamPart<TOOLS>>,
    input: {
        model: string
        forwardedTools: readonly string[]
        /** Forwarded under another name: ElevenLabs only knows its own system tools. */
        forwardAs?: Readonly<Record<string, string>>
        startedAt?: number
        onForward?: (input: {
            tool: string
            outcome: unknown
            args: Record<string, unknown>
        }) => Promise<unknown>
    }
): ReadableStream<Uint8Array> => {
    const id = `chatcmpl-${crypto.randomUUID()}`
    const created = Math.floor(Date.now() / 1000)
    const startedAt = input.startedAt ?? Date.now()
    const chunk = (delta: Record<string, unknown>, finishReason: string | null = null) =>
        encoder.encode(
            `data: ${JSON.stringify({
                id,
                object: "chat.completion.chunk",
                created,
                model: input.model,
                choices: [{ index: 0, delta, finish_reason: finishReason }]
            })}\n\n`
        )

    return new ReadableStream({
        async start(controller) {
            let finishReason = "stop"
            let toolIndex = 0
            let firstWordsMs: number | null = null
            controller.enqueue(chunk({ role: "assistant" }))
            try {
                for await (const part of parts) {
                    if (part.type === "text-delta" && part.text !== "") {
                        firstWordsMs ??= Date.now() - startedAt
                        controller.enqueue(chunk({ content: part.text }))
                    } else if (part.type === "tool-call") {
                        log("wake-call.tool-call", { tool: part.toolName })
                        if (!input.forwardedTools.includes(part.toolName)) continue
                        finishReason = "tool_calls"
                        //  A turn with no words of its own speaks the tool's farewell, so a call
                        //  never ends on silence.
                        const { message, outcome, ...args } = part.input as Record<string, unknown>
                        //  Lets the caller note that the call is over before the hang-up goes out.
                        await input.onForward?.({ tool: part.toolName, outcome, args })
                        if (firstWordsMs === null && typeof message === "string") {
                            firstWordsMs = Date.now() - startedAt
                            controller.enqueue(chunk({ content: message }))
                        }
                        controller.enqueue(
                            chunk({
                                tool_calls: [
                                    {
                                        index: toolIndex++,
                                        id: part.toolCallId,
                                        type: "function",
                                        function: {
                                            name: input.forwardAs?.[part.toolName] ?? part.toolName,
                                            arguments: JSON.stringify(args)
                                        }
                                    }
                                ]
                            })
                        )
                    } else if (part.type === "tool-error") {
                        log("wake-call.tool-error", {
                            tool: part.toolName,
                            error: describeError(part.error)
                        })
                    } else if (part.type === "error") {
                        throw part.error
                    }
                }
            } catch (error) {
                //  Mid-stream there is no status code left to set; end the turn cleanly and log it.
                log("wake-call.turn-failed", { error: describeError(error) })
            }
            log("wake-call.turn-done", {
                firstWordsMs,
                totalMs: Date.now() - startedAt,
                finishReason
            })
            controller.enqueue(chunk({}, finishReason))
            controller.enqueue(encoder.encode("data: [DONE]\n\n"))
            controller.close()
        }
    })
}
