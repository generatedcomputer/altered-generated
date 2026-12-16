/**
 * Every gray the themes use. One ramp, as lightness in 64ths, is placed between each theme's own
 * background and brightest text, so all four share the same steps. Why each step exists is in DESIGN.md.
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

/**
 * A theme is its two ends, in 64ths. Light's are the marketing site's markdown renderer in light mode.
 * Darkest is the ramp exactly as written.
 */
export const variants = {
    Light: { appearance: "light", ground: 63, bright: 16 },
    Dark: { appearance: "dark", ground: 8, bright: 64 },
    Darker: { appearance: "dark", ground: 6, bright: 64 },
    Darkest: { appearance: "dark", ground: 4, bright: 64 }
} as const

export type Variant = keyof typeof variants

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

/** Moves a step of the ramp to the same place between a theme's two ends, by how light it looks. */
const place = (lightness64ths: number, variant: Variant): number => {
    const ends = variants[variant]
    const [ground, bright] = [toPerceived(ramp.ground), toPerceived(ramp.bright)]
    const distance = (toPerceived(lightness64ths) - ground) / (bright - ground)
    const start = toPerceived(ends.ground)

    return fromPerceived(start + distance * (toPerceived(ends.bright) - start))
}

const toHexByte = (value: number): string => Math.round(value).toString(16).padStart(2, "0")

const toHex = (lightness64ths: number, opacity = 1): string =>
    `#${toHexByte((lightness64ths / 64) * 255).repeat(3)}${toHexByte(opacity * 255)}`

export type Tones = Record<Tone, string> & {
    transparent: string
    /** See-through, in 64ths, for the few things Zed lays over text: scrollbars and the minimap. */
    veil: (opacity64ths: number) => string
}

export const createTones = (variant: Variant): Tones => {
    const tones = Object.fromEntries(
        Object.entries(ramp).map(([tone, lightness]) => [tone, toHex(place(lightness, variant))])
    ) as Record<Tone, string>

    return {
        ...tones,
        transparent: toHex(variants[variant].ground, 0),
        veil: opacity64ths => toHex(variants[variant].bright, opacity64ths / 64)
    }
}
