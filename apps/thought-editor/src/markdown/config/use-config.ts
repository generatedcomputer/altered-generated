import { useState } from "react"
import { log } from "../../observability/log.ts"
import { type MarkdownConfig, markdownConfig } from "./markdown.config.ts"

type Toggles = Pick<MarkdownConfig, "focus" | "compact" | "inspector">

const KEY = "markdown.toggles"

const { focus, compact, inspector } = markdownConfig
const defaults: Toggles = { focus, compact, inspector }

const isToggles = (value: unknown): value is Toggles => {
    const toggles = value as Partial<Toggles> | null | undefined
    return (
        (toggles?.focus === "ring" || toggles?.focus === "background") &&
        typeof toggles.compact === "boolean" &&
        typeof toggles.inspector === "boolean"
    )
}

/** What was last switched in the app, unless the config file has changed since: then the file wins. */
const load = (): Toggles => {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null")
        const isCurrent = JSON.stringify(saved?.defaults) === JSON.stringify(defaults)
        return isCurrent && isToggles(saved.toggles) ? saved.toggles : defaults
    } catch (cause) {
        log("error", "unreadable toggles, using the config file", { cause })
        return defaults
    }
}

export const useConfig = () => {
    const [toggles, setToggles] = useState(load)

    const change = (changes: Partial<Toggles>) => {
        const next = { ...toggles, ...changes }
        setToggles(next)
        try {
            localStorage.setItem(KEY, JSON.stringify({ defaults, toggles: next }))
        } catch (cause) {
            log("error", "toggles not saved", { cause })
        }
    }

    return { config: { ...markdownConfig, ...toggles }, change }
}
