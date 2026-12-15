import type { TextStreamPart, ToolSet } from "ai"
import { describe, expect, it } from "vitest"
import { toChatCompletionStream, toModelMessages } from "./openai-compat.ts"

const collect = async (parts: unknown[]) => {
    async function* source() {
        yield* parts as TextStreamPart<ToolSet>[]
    }
    const text = await new Response(
        toChatCompletionStream(source(), { model: "m", forwardedTools: ["end_call"] })
    ).text()
    const events = text.split("\n\n").filter(Boolean)
    expect(events.at(-1)).toBe("data: [DONE]")
    return events.slice(0, -1).map(event => JSON.parse(event.slice("data: ".length)).choices[0])
}

describe("toModelMessages", () => {
    it("keeps spoken turns and drops the rest", () => {
        expect(
            toModelMessages([
                { role: "system", content: "ignored" },
                { role: "assistant", content: "Get up." },
                { role: "user", content: [{ type: "text", text: "I'm up" }] },
                { role: "assistant", content: null },
                { role: "tool", content: "x" }
            ])
        ).toEqual([
            { role: "assistant", content: "Get up." },
            { role: "user", content: "I'm up" }
        ])
    })
})

describe("toChatCompletionStream", () => {
    it("streams text and stops", async () => {
        const choices = await collect([
            { type: "text-delta", id: "1", text: "Feet " },
            { type: "text-delta", id: "1", text: "down." }
        ])
        expect(choices.map(choice => choice.delta.content ?? "").join("")).toBe("Feet down.")
        expect(choices.at(-1).finish_reason).toBe("stop")
    })

    it("forwards end_call as an OpenAI tool call and keeps our own tools local", async () => {
        const choices = await collect([
            {
                type: "tool-call",
                toolCallId: "a",
                toolName: "confirm_awake",
                input: { plan: "run" }
            },
            { type: "text-delta", id: "1", text: "Lock in." },
            {
                type: "tool-call",
                toolCallId: "b",
                toolName: "end_call",
                input: { reason: "done", message: "Go." }
            }
        ])
        const calls = choices.flatMap(choice => choice.delta.tool_calls ?? [])
        expect(calls).toEqual([
            {
                index: 0,
                id: "b",
                type: "function",
                function: {
                    name: "end_call",
                    arguments: JSON.stringify({ reason: "done" })
                }
            }
        ])
        expect(choices.at(-1).finish_reason).toBe("tool_calls")
    })

    it("speaks the farewell when nothing was said", async () => {
        const choices = await collect([
            {
                type: "tool-call",
                toolCallId: "b",
                toolName: "end_call",
                input: { reason: "done", message: "Go." }
            }
        ])
        const [call] = choices.flatMap(choice => choice.delta.tool_calls ?? [])
        expect(JSON.parse(call.function.arguments)).toEqual({ reason: "done" })
        expect(choices.map(choice => choice.delta.content ?? "").join("")).toBe("Go.")
    })
})
