import { expect, it } from "vitest"
import { recentDecisions } from "./knowledge.ts"

it("keeps the newest decisions whole", () => {
    const markdown =
        "# Decisions\n\n### D1 - a\none\n\n## Group\n\n### D2 - b\ntwo\n\n### D3 - c\nthree\n"
    expect(recentDecisions(markdown, 2)).toBe("### D2 - b\ntwo\n\n### D3 - c\nthree\n")
    expect(recentDecisions("no decisions", 2)).toBe("")
})
