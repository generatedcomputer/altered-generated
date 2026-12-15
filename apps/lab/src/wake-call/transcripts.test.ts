import { describe, expect, it } from "vitest"
import { fileName, toMarkdown } from "./transcripts.ts"

describe("transcripts", () => {
    const call = {
        id: "conv_abcdef123456",
        status: "done",
        startedAt: Date.parse("2026-12-15T05:13:58Z") / 1000,
        seconds: 125,
        inbound: false,
        phone: true,
        mode: "koa",
        session: null,
        lines: [
            { role: "assistant" as const, content: "Hey.", at: 0 },
            { role: "user" as const, content: "Let me think out loud.", at: 65 }
        ]
    }

    it("names a file by his local time, and the same call always the same way", () => {
        expect(fileName(call, "America/Edmonton")).toMatch(/^2026-12-14-2[23]13-123456\.md$/)
    })

    it("keeps every word and says whose it is", () => {
        const text = toMarkdown(call, "America/Edmonton")
        expect(text).toContain("**Caller (0:00):** Hey.")
        expect(text).toContain("**Him (1:05):** Let me think out loud.")
        expect(text).toContain("We rang him, koa mode, 2:05 long")
    })
})
