/**
 * Every gray the themes use, as a lightness in 64ths: the thought editor grid's ramp, filled in with
 * the marketing site's steps. Only dark is written down, and light is worked out from it.
 *
 * Text never shares a tone with what can lie behind it: backgrounds stop at `strong` and text starts
 * at `faint`. That keeps every state readable, and none can swallow or invert a piece of syntax.
 */
const ramp = {
    //  Backgrounds. Ground, removed, added, and strong look evenly spaced.
    ground: 4,
    hover: 6,
    removed: 7,
    selected: 8,
    added: 9.5,
    strong: 12,

    //  Text, from barely there to brightest.
    faint: 16,
    quiet: 24,
    muted: 32,
    soft: 40,
    body: 48,
    bright: 64
} as const

export type Appearance = "dark" | "light"
export type Tone = keyof typeof ramp

/** The tones that can lie behind text, and the ones text is drawn in. */
export const backgroundTones = [
    "ground",
    "hover",
    "removed",
    "selected",
    "added",
    "strong"
] as const
export const textTones = ["faint", "quiet", "muted", "soft", "body", "bright"] as const

/** The markdown renderer's light background and darkest text, where the light theme starts and ends. */
const lightEnds = { ground: 63, bright: 16 }

/** CIE lightness, 0 to 100: equal steps look equally far apart. */
const toPerceived = (lightness64ths: number): number => {
    const value = lightness64ths / 64
    const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4

    return linear <= 216 / 24389 ? (linear * 24389) / 27 : 116 * Math.cbrt(linear) - 16
}

const fromPerceived = (perceived: number): number => {
    const linear = perceived <= 8 ? (perceived * 27) / 24389 : ((perceived + 16) / 116) ** 3

    return 64 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055)
}

/** Dark turned inside out, then its levels pulled in so it ends at the renderer's two light ends. */
const invert = (lightness64ths: number): number => {
    const ground = toPerceived(ramp.ground)
    const distance = (toPerceived(lightness64ths) - ground) / (toPerceived(ramp.bright) - ground)
    const lightGround = toPerceived(lightEnds.ground)

    return fromPerceived(lightGround + distance * (toPerceived(lightEnds.bright) - lightGround))
}

const toHexByte = (value: number): string => Math.round(value).toString(16).padStart(2, "0")

const toHex = (lightness64ths: number, opacity = 1): string =>
    `#${toHexByte((lightness64ths / 64) * 255).repeat(3)}${toHexByte(opacity * 255)}`

export type Tones = Record<Tone, string> & {
    transparent: string
    /** See-through, in 64ths, for the few things Zed lays over text: scrollbars and the minimap. */
    veil: (opacity64ths: number) => string
}

export const createTones = (appearance: Appearance): Tones => {
    const place = appearance === "dark" ? (tone: number) => tone : invert
    const tones = Object.fromEntries(
        Object.entries(ramp).map(([tone, lightness]) => [tone, toHex(place(lightness))])
    ) as Record<Tone, string>

    return {
        ...tones,
        transparent: toHex(place(ramp.ground), 0),
        veil: opacity64ths => toHex(place(ramp.bright), opacity64ths / 64)
    }
}
