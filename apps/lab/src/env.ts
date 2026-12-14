/**
 * Reads a required environment variable. A missing value is a loud failure, never a default.
 */
export const requireEnv = (name: string): string => {
    const value = process.env[name]?.trim()
    if (!value) throw new Error(`Missing required environment variable ${name}`)
    return value
}

/** The public origin of the lab server, no trailing slash. QStash and ElevenLabs call it. */
export const publicUrl = (): string => requireEnv("LAB_PUBLIC_URL").replace(/\/+$/, "")
