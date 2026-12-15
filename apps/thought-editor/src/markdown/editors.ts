import { matchShortcut, type Shortcut } from "../keyboard/shortcut.ts"

/** The other two editors over the same thoughts, and the keys that leave for them. */
export const otherEditors: { title: string; path: string; shortcut: Shortcut }[] = [
    { title: "Open Classic Editor", path: "/", shortcut: { key: "1", ctrl: true } },
    { title: "Open Grid Editor", path: "/grid", shortcut: { key: "2", ctrl: true } }
]

/** Leaves for another editor when the key is one of theirs. True when it was. */
export const openOtherEditor = (event: KeyboardEvent) => {
    const editor = otherEditors.find(({ shortcut }) => matchShortcut(shortcut, event))
    if (!editor) return false
    location.assign(editor.path)
    return true
}
