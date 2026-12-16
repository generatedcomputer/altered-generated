/**
 * ALTERED's color system, as on the marketing site: one background, one foreground, and the
 * foreground mixed over the background in 64ths. The site's own steps are 4 (lines, fills),
 * 16 (line numbers, links), 32 (syntax, code), 48 (body), and 64 (headings, strong). Step 8 is the one
 * addition, from the same ladder: an editor has to tell a selected row from a hovered one.
 */
export type Step = 4 | 8 | 16 | 32 | 48 | 64

export type Appearance = "dark" | "light"

/** Opaque colors, as 0 to 255 channels. */
type Rgb = readonly [number, number, number]

const gray = (lightness64ths: number): Rgb => {
    const channel = (lightness64ths / 64) * 255

    return [channel, channel, channel]
}

const ground: Record<Appearance, { foreground: Rgb; background: Rgb }> = {
    dark: { foreground: gray(64), background: gray(4) },
    light: { foreground: gray(16), background: gray(63) }
}

/**
 * The hue angles (OKLCH) of Cursor Dark's status colors. Hue is only for what gray cannot say:
 * added, deleted, changed, conflicted, wrong, and the colors terminal programs ask for.
 */
const hueAngles = {
    red: 15,
    yellow: 84,
    green: 131,
    cyan: 217,
    blue: 249,
    magenta: 333
} as const

export type Hue = keyof typeof hueAngles

/** One lightness and one chroma for every hue, so no status is louder than another. */
const hueTones: Record<Appearance, { lightness: number; chroma: number }> = {
    dark: { lightness: 0.74, chroma: 0.09 },
    light: { lightness: 0.54, chroma: 0.11 }
}

const mix = (over: Rgb, under: Rgb, amount: number): Rgb => [
    over[0] * amount + under[0] * (1 - amount),
    over[1] * amount + under[1] * (1 - amount),
    over[2] * amount + under[2] * (1 - amount)
]

const toHexByte = (channel: number): string =>
    Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0")

const toHex = (color: Rgb, alpha = 1): string =>
    `#${[...color, alpha * 255].map(toHexByte).join("")}`

const oklchToRgb = (lightness: number, chroma: number, hue: number): Rgb => {
    const a = chroma * Math.cos((hue * Math.PI) / 180)
    const b = chroma * Math.sin((hue * Math.PI) / 180)

    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3

    const encode = (linear: number): number => {
        const clamped = Math.min(1, Math.max(0, linear))

        return 255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055)
    }

    return [
        encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
        encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
        encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
    ]
}

export type Scale = {
    background: string
    transparent: string
    /** The darkest color of the two, whichever side it is on. */
    black: string
    /** The foreground at a step, mixed into the background. For text, lines, and solid fills. */
    solid: (step: Step) => string
    /** The foreground at a step, see-through. For states that lie over something else. */
    overlay: (step: Step) => string
    /** A hue, optionally mixed into the background at a step. */
    hue: (hue: Hue, step?: Step) => string
    hueOverlay: (hue: Hue, step: Step) => string
    /** A hue moved toward the foreground, for a terminal's bright colors. */
    hueBright: (hue: Hue) => string
}

export const createScale = (appearance: Appearance): Scale => {
    const { foreground, background } = ground[appearance]
    const { lightness, chroma } = hueTones[appearance]

    const rgbOf = (hue: Hue): Rgb => oklchToRgb(lightness, chroma, hueAngles[hue])

    return {
        background: toHex(background),
        transparent: toHex(background, 0),
        black: toHex(appearance === "dark" ? background : foreground),
        solid: step => toHex(mix(foreground, background, step / 64)),
        overlay: step => toHex(foreground, step / 64),
        hue: (hue, step = 64) => toHex(mix(rgbOf(hue), background, step / 64)),
        hueOverlay: (hue, step) => toHex(rgbOf(hue), step / 64),
        hueBright: hue => toHex(mix(foreground, rgbOf(hue), 16 / 64))
    }
}
