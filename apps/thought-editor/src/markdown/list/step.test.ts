import { describe, expect, it } from "vitest"
import { step } from "./step.ts"

describe("step", () => {
    it("moves one place either way", () => {
        expect(step(["a", "b", "c"], "a", 1)).toBe("b")
        expect(step(["a", "b", "c"], "c", -1)).toBe("b")
    })

    it("wraps at both ends", () => {
        expect(step(["a", "b", "c"], "c", 1)).toBe("a")
        expect(step(["a", "b", "c"], "a", -1)).toBe("c")
    })

    it("starts from the top when the current entry is gone, and has nowhere to go in an empty list", () => {
        expect(step(["a", "b"], "gone", -1)).toBe("a")
        expect(step([], "a", 1)).toBeUndefined()
    })
})
