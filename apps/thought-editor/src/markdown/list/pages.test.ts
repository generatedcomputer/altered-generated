import { describe, expect, it } from "vitest"
import { pageAt, turnPage } from "./pages.ts"

const entries = ["a", "b", "c", "d", "e"]

describe("pages", () => {
    it("finds the page an entry is on", () => {
        expect(pageAt(entries, 0, 2)).toEqual({ page: 0, count: 3, entries: ["a", "b"] })
        expect(pageAt(entries, 3, 2)).toEqual({ page: 1, count: 3, entries: ["c", "d"] })
    })

    it("leaves the last page short, and gives an empty list one page", () => {
        expect(pageAt(entries, 4, 2).entries).toEqual(["e"])
        expect(pageAt([], 0, 2)).toEqual({ page: 0, count: 1, entries: [] })
    })

    it("goes round at both ends", () => {
        expect(turnPage(0, 3, -1)).toBe(2)
        expect(turnPage(2, 3, 1)).toBe(0)
        expect(turnPage(0, 1, 1)).toBe(0)
    })
})
