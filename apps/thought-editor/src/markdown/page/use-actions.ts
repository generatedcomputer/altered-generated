import { useEffect, useState } from "react"
import { type Thought, thoughtTitle } from "../../data/model.ts"
import type { Shortcut } from "../../keyboard/shortcut.ts"
import { log } from "../../observability/log.ts"
import type { useConfig } from "../config/use-config.ts"

export type Action = {
    id: string
    title: string
    /** What it applies to, or what it is set to now. */
    detail: string
    shortcut: Shortcut
    /** A switch leaves the menu open, to try it back and forth. */
    isSwitch?: boolean
    run: () => void
}

/** Everything the actions menu lists. Each also answers to its key while the menu is closed. */
export const useActions = (
    current: Thought | undefined,
    { config, change }: ReturnType<typeof useConfig>
) => {
    const [status, setStatus] = useState("")

    useEffect(() => {
        if (!status) return
        const timer = setTimeout(() => setStatus(""), 2000)
        return () => clearTimeout(timer)
    }, [status])

    const copy = async (content: string) => {
        try {
            await navigator.clipboard.writeText(content)
            setStatus("Copied.")
        } catch (cause) {
            log("error", "clipboard write refused", { cause })
            setStatus("The clipboard was refused.")
        }
    }

    const actions: Action[] = [
        ...(current
            ? [
                  {
                      id: "copy",
                      title: "Copy Content",
                      detail: thoughtTitle(current),
                      shortcut: { key: "c", mod: true },
                      run: () => void copy(current.content)
                  }
              ]
            : []),
        {
            id: "inspector",
            title: "Toggle Inspector",
            detail: config.inspector ? "on" : "off",
            shortcut: { key: "i", mod: true },
            isSwitch: true,
            run: () => change({ inspector: !config.inspector })
        },
        {
            id: "compact",
            title: "Toggle Compact",
            detail: config.compact ? "on" : "off",
            shortcut: { key: "d", ctrl: true },
            isSwitch: true,
            run: () => change({ compact: !config.compact })
        },
        {
            id: "focus",
            title: "Switch Focus Style",
            detail: config.focus,
            shortcut: { key: "f", ctrl: true },
            isSwitch: true,
            run: () => change({ focus: config.focus === "ring" ? "background" : "ring" })
        },
        {
            id: "classic",
            title: "Open Classic Editor",
            detail: "/",
            shortcut: { key: "1", ctrl: true },
            run: () => location.assign("/")
        },
        {
            id: "grid",
            title: "Open Grid Editor",
            detail: "/grid",
            shortcut: { key: "2", ctrl: true },
            run: () => location.assign("/grid")
        }
    ]

    return { actions, status }
}
