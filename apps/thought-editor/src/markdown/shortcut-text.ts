import { type Shortcut, shortcutKeys } from "../keyboard/shortcut.ts"

const words: Record<string, string> = {
    "⌃": "ctrl",
    "⌥": "option",
    "⇧": "shift",
    "⌘": "cmd",
    "←": "left",
    "→": "right",
    ESC: "esc"
}

/** A shortcut in plain characters, e.g. `cmd-k`, so it keeps to the monospaced line. */
export const shortcutText = (shortcut: Shortcut) =>
    shortcutKeys(shortcut)
        .map(key => words[key] ?? key.toLowerCase())
        .join("-")
