import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { themeFamily } from "./theme.ts"
import { zedColorKeys, zedStatusNames } from "./zed-keys.ts"

const channelsOf = (hex: string): number[] =>
    [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16))

const isGray = (hex: string): boolean => new Set(channelsOf(hex)).size === 1

const luminanceOf = (hex: string): number => {
    const [red = 0, green = 0, blue = 0] = channelsOf(hex).map(channel => {
        const value = channel / 255

        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const contrastOf = (one: string, other: string): number => {
    const [dark = 0, light = 0] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => a - b)

    return (light + 0.05) / (dark + 0.05)
}

it("matches the built file, so the source and what Zed loads never drift", () => {
    const built = readFileSync(new URL("../themes/altered.json", import.meta.url), "utf8")

    expect(JSON.parse(built)).toEqual(themeFamily)
})

describe.each(themeFamily.themes)("$name", ({ style }) => {
    it("sets every color Zed reads to a valid opaque or see-through hex", () => {
        const keys = [
            ...zedColorKeys,
            ...zedStatusNames.flatMap(
                name => [name, `${name}.background`, `${name}.border`] as const
            )
        ]

        for (const key of keys) expect(style[key], key).toMatch(/^#[0-9a-f]{8}$/)
    })

    it("fills all eight player slots, so none shows a stock color", () => {
        expect(style.players).toHaveLength(8)
    })

    it("keeps syntax gray, apart from diffs and errors", () => {
        for (const [capture, { color }] of Object.entries(style.syntax))
            if (!capture.startsWith("diff.") && capture !== "error")
                expect(isGray(color), capture).toBe(true)
    })

    it("keeps body text and every status readable on the background", () => {
        const background = style["editor.background"]

        for (const key of [
            "text",
            "editor.foreground",
            "terminal.foreground",
            "created",
            "modified",
            "deleted",
            "renamed",
            "conflict",
            "error",
            "warning"
        ] as const)
            expect(contrastOf(style[key], background), key).toBeGreaterThanOrEqual(4.5)
    })

    it("gives each git status its own color", () => {
        const statuses = [
            "created",
            "modified",
            "deleted",
            "renamed",
            "conflict",
            "ignored"
        ] as const

        expect(new Set(statuses.map(status => style[status])).size).toBe(statuses.length)
    })
})
