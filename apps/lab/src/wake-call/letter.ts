import { createHmac, timingSafeEqual } from "node:crypto"
import { publicUrl, requireEnv } from "../env.ts"
import { log } from "../log.ts"
import { githubFetch } from "./knowledge.ts"

export { hasLetter } from "./letter-config.ts"

import type { WakeConfig } from "./store.ts"
import { textOperator } from "./twilio.ts"

/**
 * His letter (D404): a page he reads and a recording the call plays, both kept in the private
 * knowledge base and fetched when asked for. A link is the only way in, so it carries an expiry
 * and a signature, and it only ever goes to his own phone.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const LINK_LIFETIME_MS = 7 * DAY_MS
const SIGNATURE_LENGTH = 22

/** Its own key, derived from a secret the server already holds; empty or missing fails loudly. */
const linkKey = (): Buffer =>
    createHmac("sha256", requireEnv("LAB_LLM_SECRET")).update("letter links").digest()

const sign = (expires: string): string =>
    createHmac("sha256", linkKey())
        .update(`letter:${expires}`)
        .digest("base64url")
        .slice(0, SIGNATURE_LENGTH)

export const letterToken = (now: Date, lifetimeMs = LINK_LIFETIME_MS): string => {
    const expires = Math.floor((now.getTime() + lifetimeMs) / 1000).toString(36)
    return `${expires}.${sign(expires)}`
}

export const isValidToken = (token: string, now: Date): boolean => {
    const [expires, signature, ...rest] = token.split(".")
    if (expires === undefined || signature === undefined || rest.length > 0) return false
    const seconds = Number.parseInt(expires, 36)
    if (!Number.isFinite(seconds) || seconds * 1000 < now.getTime()) return false
    const expected = Buffer.from(sign(expires))
    const given = Buffer.from(signature)
    return given.length === expected.length && timingSafeEqual(given, expected)
}

export const letterPath = "/wake-call/letter"
export const letterUrl = (token: string): string => `${publicUrl()}${letterPath}/${token}`
export const letterAudioUrl = (token: string): string => `${letterUrl(token)}/audio.mp3`

const contentsPath = (path: string): string =>
    `contents/${path.split("/").map(encodeURIComponent).join("/")}`

export const readLetter = async (config: Pick<WakeConfig, "letterPath">): Promise<string> =>
    (await githubFetch(contentsPath(config.letterPath), "application/vnd.github.raw+json")).text()

/** Streamed straight through, so its size is no concern. Byte ranges pass through for Safari. */
export const fetchLetterAudio = (
    config: Pick<WakeConfig, "letterAudioPath">,
    range: string | undefined
): Promise<Response> =>
    githubFetch(contentsPath(config.letterAudioPath), "application/vnd.github.raw+json", {
        //  Long enough for a slow listener to finish streaming; the first byte comes in under one.
        timeoutMs: 5 * 60 * 1000,
        headers: range === undefined ? {} : { range }
    })

/** Texts him a fresh link. Returns false when Twilio refused it; the call carries on either way. */
export const textLetterLink = async (now: Date): Promise<boolean> => {
    const url = letterUrl(letterToken(now))
    try {
        const sid = await textOperator(`Your letter, to read along: ${url}`)
        log("wake-call.letter-texted", { sid })
        return true
    } catch (error) {
        log("wake-call.letter-text-failed", { error: String(error) })
        return false
    }
}
