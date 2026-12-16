import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { themeFamily } from "./theme.ts"
import { backgroundTones, createTones, textTones } from "./tones.ts"
import { zedColorKeys, zedStatusNames } from "./zed-keys.ts"

const channelOf = (hex: string): number => Number.parseInt(hex.slice(1, 3), 16)

const luminanceOf = (hex: string): number => {
    const value = channelOf(hex) / 255

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const contrastOf = (one: string, other: string): number => {
    const [dark = 0, light = 0] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => a - b)

    return (light + 0.05) / (dark + 0.05)
}

it("matches the built file, so the source and what Zed loads never drift", () => {
    const built = readFileSync(new URL("../themes/altered.json", import.meta.url), "utf8")

    expect(JSON.parse(built)).toEqual(themeFamily)
})

describe.each(themeFamily.themes)("$name", ({ appearance, style }) => {
    const tones = createTones(appearance)
    const backgrounds = backgroundTones.map(tone => tones[tone])
    const texts = textTones.map(tone => tones[tone])

    it("sets every color Zed reads", () => {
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

    it("has no hue anywhere", () => {
        const colors = JSON.stringify(style).match(/#[0-9a-f]{8}/g) ?? []

        for (const color of colors) expect(color).toMatch(/^#([0-9a-f]{2})\1\1[0-9a-f]{2}$/)
    })

    it("keeps every background clear of every text tone, so nothing collides or inverts", () => {
        const side = appearance === "dark" ? 1 : -1

        for (const background of backgrounds)
            for (const text of texts)
                expect((channelOf(text) - channelOf(background)) * side).toBeGreaterThanOrEqual(15)
    })

    it("steps up from the ground to a deletion, an addition, then a changed word", () => {
        const side = appearance === "dark" ? 1 : -1
        const steps = [
            style["editor.background"],
            style["editor.diff_hunk.deleted.background"],
            style["editor.diff_hunk.added.background"],
            style["version_control.word_added"]
        ].map(color => channelOf(color) * side)

        for (const [index, step] of steps.slice(1).entries())
            expect(step - (steps[index] ?? Number.NaN)).toBeGreaterThanOrEqual(6)
    })

    it("draws a definition brighter than the same name in use", () => {
        for (const [defined, used] of [
            ["function.definition", "function.call"],
            ["type.definition", "type"],
            ["function.method", "function.method.call"]
        ] as const) {
            expect(style.syntax[defined]?.color).toBe(tones.bright)
            expect(style.syntax[used]?.color).toBe(tones.body)
        }
    })

    it("draws syntax only in text tones, over background tones", () => {
        for (const [capture, { color, background_color }] of Object.entries(style.syntax)) {
            expect(texts, capture).toContain(color)
            if (background_color) expect(backgrounds, capture).toContain(background_color)
        }
    })

    it("lays only background tones behind code", () => {
        for (const key of zedColorKeys)
            if (/^(editor|search|version_control)\..*(background|word_|marker)/.test(key))
                expect(backgrounds, key).toContain(style[key])

        for (const { selection } of style.players) expect(backgrounds).toContain(selection)
    })

    it("bolds only functions and types, and what markdown itself makes bold", () => {
        const bold = Object.entries(style.syntax)
            .filter(([, { font_weight }]) => font_weight)
            .map(([capture]) => capture)

        expect(bold.sort()).toEqual([
            "concept",
            "emphasis.strong",
            "enum",
            "function",
            "function.call",
            "function.definition",
            "function.special.definition",
            "link_text",
            "link_uri",
            "markup.heading",
            "markup.link",
            "title",
            "type",
            "type.class.definition",
            "type.definition",
            "type.parameter.definition"
        ])
    })

    it("keeps terminal text above the tones Zed replaces with white", () => {
        const allowed = [tones.soft, tones.body, tones.bright]

        for (const key of zedColorKeys)
            if (/^terminal\.(ansi\..+|.*foreground)$/.test(key))
                if (key !== "terminal.ansi.background" && key !== "terminal.ansi.black")
                    expect(allowed, key).toContain(style[key])
    })

    it("keeps what you read and write readable", () => {
        for (const key of ["text", "terminal.foreground"] as const)
            expect(contrastOf(style[key], style["editor.background"]), key).toBeGreaterThan(4.5)

        expect(contrastOf(style["editor.foreground"], style["editor.background"])).toBeGreaterThan(
            3.5
        )
    })

    it("tells plain, changed, new, deleted, and ignored files apart", () => {
        const files = [
            style["text.muted"],
            style.modified,
            style.created,
            style.deleted,
            style.ignored
        ]

        expect(new Set(files).size).toBe(files.length)
    })
})

it("starts and ends light where the markdown renderer does", () => {
    const light = createTones("light")

    expect([light.ground, light.bright]).toEqual(["#fbfbfbff", "#404040ff"])
})
