import type { ModelMessage, TextStreamPart, ToolSet } from "ai"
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
    messages: z.array(z.object({ role: z.string(), content: contentSchema.optional() }).loose())
})

const textOf = (content: z.infer<typeof contentSchema> | undefined): string =>
    typeof content === "string" ? content : (content ?? []).map(part => part.text ?? "").join("")

/**
 * The spoken history as model messages. ElevenLabs' system message is dropped (our server builds
 * the instructions), and tool bookkeeping is dropped because each turn's tools already ran here.
 */
export const toModelMessages = (
    messages: z.infer<typeof chatRequestSchema>["messages"]
): ModelMessage[] =>
    messages.flatMap((message): ModelMessage[] => {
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
    input: { model: string; forwardedTools: readonly string[]; startedAt?: number }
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
                        //  ElevenLabs speaks `message` before hanging up. It is the fallback for a
                        //  turn with no words; after spoken text it would be a second goodbye.
                        const { message, ...args } = part.input as Record<string, unknown>
                        const spoken = firstWordsMs !== null || message === undefined
                        controller.enqueue(
                            chunk({
                                tool_calls: [
                                    {
                                        index: toolIndex++,
                                        id: part.toolCallId,
                                        type: "function",
                                        function: {
                                            name: part.toolName,
                                            arguments: JSON.stringify(
                                                spoken ? args : { ...args, message }
                                            )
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
