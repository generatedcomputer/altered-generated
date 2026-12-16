/**
 * Every gray the themes use, as a lightness in 64ths. The dark column is the thought editor grid's
 * own ramp, filled in with the marketing site's steps; the light column is its inverse.
 *
 * Text never shares a tone with what can lie behind it: backgrounds stop at `strong` and text starts
 * at `faint`. That keeps every state readable, and none can swallow or invert a piece of syntax.
 */
const lightness = {
    dark: {
        //  Backgrounds, from below the ground to the strongest fill.
        sunk: 1,
        ground: 4,
        hover: 6,
        selected: 8,
        strong: 12,

        //  Text, from barely there to brightest.
        faint: 16,
        quiet: 24,
        muted: 32,
        soft: 40,
        body: 48,
        bright: 64
    },
    light: {
        sunk: 64,
        ground: 63,
        hover: 61,
        selected: 59,
        strong: 55,

        faint: 48,
        quiet: 40,
        muted: 32,
        soft: 24,
        body: 16,
        bright: 4
    }
} as const

export type Appearance = keyof typeof lightness
export type Tone = keyof (typeof lightness)["dark"]

/** The tones that can lie behind text, and the ones text is drawn in. */
export const backgroundTones = ["sunk", "ground", "hover", "selected", "strong"] as const
export const textTones = ["faint", "quiet", "muted", "soft", "body", "bright"] as const

const toHexByte = (value: number): string => Math.round(value).toString(16).padStart(2, "0")

const toHex = (lightness64ths: number, opacity = 1): string =>
    `#${toHexByte((lightness64ths / 64) * 255).repeat(3)}${toHexByte(opacity * 255)}`

export type Tones = Record<Tone, string> & {
    transparent: string
    /** See-through, in 64ths, for the few things Zed lays over text: scrollbars and the minimap. */
    veil: (opacity64ths: number) => string
}

export const createTones = (appearance: Appearance): Tones => {
    const column = lightness[appearance]
    const tones = Object.fromEntries(
        Object.entries(column).map(([tone, value]) => [tone, toHex(value)])
    ) as Record<Tone, string>

    return {
        ...tones,
        transparent: toHex(column.ground, 0),
        veil: opacity64ths => toHex(column.bright, opacity64ths / 64)
    }
}
