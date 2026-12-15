import { useEffect, useRef, useState } from "react"
import { useStore } from "../../data/store.tsx"
import { log } from "../../observability/log.ts"
import { openOtherEditor, otherEditors } from "../editors.ts"
import { ActionsMenu, type MenuAction } from "../menu/actions-menu.tsx"
import { step } from "./step.ts"
import { ThoughtRow } from "./thought-row.tsx"

/** Where Tab goes after the last thought, beside the thought ids. */
const ACTIONS = "actions"

/**
 * Every thought as a line of markdown, newest first, one blank line apart (D384).
 *
 * @remarks
 * The page scrolls as a document does, with the actions line held at the bottom of the measure.
 * The browser's own focus is the only focus: one row is in the tab order at a time, and the keys
 * below move it. Tab goes round the thoughts and the actions, the arrows round the thoughts alone.
 */
export function ThoughtsList() {
    const { thoughts } = useStore()
    const [currentId, setCurrentId] = useState<string | null>(null)
    const [isMenuOpen, setIsMenuOpen] = useState(false)
    const [status, setStatus] = useState("")
    const elements = useRef(new Map<string, HTMLElement>())
    const footer = useRef<HTMLElement>(null)

    const current = thoughts.find(thought => thought.id === currentId) ?? thoughts[0]
    const currentKey = current?.id ?? ACTIONS

    const focus = (key: string | undefined) => {
        if (key) elements.current.get(key)?.focus()
    }

    //  The first thought is focused on opening, so the first Tab already moves.
    const firstKey = useRef(currentKey)
    useEffect(() => elements.current.get(firstKey.current)?.focus(), [])

    useEffect(() => {
        const ids = thoughts.map(thought => thought.id)

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing) return
            if (openOtherEditor(event)) return event.preventDefault()
            if (event.metaKey || event.ctrlKey || event.altKey) return

            const focused = document.activeElement === elements.current.get(ACTIONS)
            const target =
                event.key === "Tab"
                    ? step(
                          [...ids, ACTIONS],
                          focused ? ACTIONS : currentKey,
                          event.shiftKey ? -1 : 1
                      )
                    : event.key === "ArrowDown" && !focused
                      ? step(ids, currentKey, 1)
                      : event.key === "ArrowUp" && !focused
                        ? step(ids, currentKey, -1)
                        : event.key.startsWith("Arrow") || event.key === "Escape"
                          ? currentKey
                          : undefined
            if (!target) return

            event.preventDefault()
            elements.current.get(target)?.focus()
        }

        window.addEventListener("keydown", handleKeyDown)
        return () => window.removeEventListener("keydown", handleKeyDown)
    }, [thoughts, currentKey])

    useEffect(() => {
        if (!isMenuOpen) return
        const handlePointerDown = (event: PointerEvent) => {
            if (!footer.current?.contains(event.target as Node)) setIsMenuOpen(false)
        }
        window.addEventListener("pointerdown", handlePointerDown)
        return () => window.removeEventListener("pointerdown", handlePointerDown)
    }, [isMenuOpen])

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

    const actions: MenuAction[] = [
        ...(current ? [{ title: "Copy Content", run: () => copy(current.content) }] : []),
        ...otherEditors.map(({ title, path, shortcut }) => ({
            title,
            shortcut,
            run: () => location.assign(path)
        }))
    ]

    const register = (key: string) => (element: HTMLElement | null) => {
        if (element) elements.current.set(key, element)
        else elements.current.delete(key)
    }

    return (
        <main className="thoughts-page grid min-h-dvh justify-items-center px-gutter pt-section">
            <div className="grid w-full max-w-measure grid-rows-[1fr_auto]">
                {thoughts.length ? (
                    <div
                        aria-label="Thoughts"
                        className="grid content-start gap-y-line pb-line"
                        role="listbox"
                    >
                        {thoughts.map(thought => (
                            <ThoughtRow
                                isCurrent={thought.id === current?.id}
                                key={thought.id}
                                onFocus={() => setCurrentId(thought.id)}
                                ref={register(thought.id)}
                                thought={thought}
                            />
                        ))}
                    </div>
                ) : (
                    <p className="text-foreground/32-64">No thoughts yet.</p>
                )}

                <footer
                    className="sticky bottom-0px-rem flex justify-between bg-background pt-(--thoughts-remainder) pb-section"
                    ref={footer}
                >
                    <output className="text-foreground/32-64">{status}</output>

                    <div className="relative">
                        <button
                            aria-expanded={isMenuOpen}
                            aria-haspopup="menu"
                            className="cursor-pointer font-bold text-accent outline-none focus:bg-selection focus:text-background focus:no-underline"
                            onClick={() => setIsMenuOpen(open => !open)}
                            ref={register(ACTIONS)}
                            type="button"
                        >
                            [Actions](action:menu)
                        </button>

                        {isMenuOpen ? (
                            <ActionsMenu
                                actions={actions}
                                onClose={() => {
                                    setIsMenuOpen(false)
                                    focus(ACTIONS)
                                }}
                            />
                        ) : null}
                    </div>
                </footer>
            </div>
        </main>
    )
}
