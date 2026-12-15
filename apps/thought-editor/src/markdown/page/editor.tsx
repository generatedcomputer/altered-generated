import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { useStore } from "../../data/store.tsx"
import { matchShortcut, type Shortcut } from "../../keyboard/shortcut.ts"
import { useConfig } from "../config/use-config.ts"
import { pageAt, turnPage } from "../list/pages.ts"
import { step } from "../list/step.ts"
import { hideWindow } from "../native-shell.ts"
import { shortcutText } from "../shortcut-text.ts"
import { ActionLink } from "./action-link.tsx"
import { ActionRow } from "./action-row.tsx"
import { focusStyle } from "./focus-style.ts"
import { Frame } from "./frame.tsx"
import { Inspector } from "./inspector.tsx"
import { Table } from "./table.tsx"
import { ThoughtRow } from "./thought-row.tsx"
import { type Action, useActions } from "./use-actions.ts"

const MENU: Shortcut = { key: "k", mod: true }
const PREVIOUS: Shortcut = { key: "arrowleft" }
const NEXT: Shortcut = { key: "arrowright" }
const CLOSE: Shortcut = { key: "escape" }

/** The links under the list, by the key they take focus under. */
const links = { previous: "link:previous", next: "link:next", menu: "link:menu" }

/** Under the list: a blank line, then the links. */
const FOOTER_LINES = 2
const TABLE_HEADER_LINES = 2
/** `| ` and ` | ` and ` |`. */
const TABLE_PIPE_WIDTH = 7

/**
 * The whole editor: a page of thoughts, or the actions in their place, over one line of links (D387).
 *
 * @remarks
 * The current thought decides the page, so there is no page to keep in step with it. The browser's
 * own focus is the only focus, and every key is handled here.
 */
export function Editor() {
    const { thoughts } = useStore()
    const settings = useConfig()
    const { config } = settings
    const [currentId, setCurrentId] = useState<string | null>(null)
    const [isMenuOpen, setIsMenuOpen] = useState(false)
    const elements = useRef(new Map<string, HTMLElement>())

    const index = Math.max(
        0,
        thoughts.findIndex(thought => thought.id === currentId)
    )
    const current = thoughts[index]
    const { page, count, entries } = pageAt(thoughts, index, config.pageSize)
    const { actions, status } = useActions(current, settings)

    const register = (key: string) => (element: HTMLElement | null) => {
        if (element) elements.current.set(key, element)
        else elements.current.delete(key)
    }
    const focus = (key: string | undefined) => {
        if (key) elements.current.get(key)?.focus()
    }
    const focusedKey = () =>
        [...elements.current].find(([, element]) => element === document.activeElement)?.[0]

    //  The first thought is focused on opening, so the first Tab already moves.
    const firstKey = useRef(current?.id)
    useEffect(() => {
        if (firstKey.current) elements.current.get(firstKey.current)?.focus()
    }, [])

    //  What is focused next may not be drawn yet, so each of these draws before it focuses.
    const select = (id: string | undefined) => {
        if (!id) return
        flushSync(() => setCurrentId(id))
        focus(id)
    }
    const openMenu = () => {
        flushSync(() => setIsMenuOpen(true))
        focus(actions[0]?.id)
    }
    const closeMenu = () => {
        flushSync(() => setIsMenuOpen(false))
        focus(current?.id)
    }

    /** Keeps the focus on a page link in use, so it can be pressed again. */
    const turn = (delta: 1 | -1) => {
        const id = thoughts[turnPage(page, count, delta) * config.pageSize]?.id
        const key = focusedKey()
        if (id && (key === links.previous || key === links.next)) setCurrentId(id)
        else select(id)
    }

    const perform = (action: Action) => {
        if (action.isSwitch) {
            //  A switch can redraw the list in another place, which drops the focus.
            const key = isMenuOpen ? action.id : (focusedKey() ?? current?.id)
            flushSync(action.run)
            focus(key)
            return
        }
        if (isMenuOpen) closeMenu()
        action.run()
    }

    /** What a key does now; undefined leaves it to the browser. */
    const commandFor = (event: KeyboardEvent): (() => void) | undefined => {
        if (matchShortcut(MENU, event)) return isMenuOpen ? closeMenu : openMenu

        const action = actions.find(({ shortcut }) => matchShortcut(shortcut, event))
        //  Text selected by dragging is what Copy means then.
        if (action?.id === "copy" && getSelection()?.isCollapsed === false) return undefined
        if (action) return () => perform(action)

        if (matchShortcut(CLOSE, event)) return isMenuOpen ? closeMenu : hideWindow
        if (!isMenuOpen && matchShortcut(PREVIOUS, event)) return () => turn(-1)
        if (!isMenuOpen && matchShortcut(NEXT, event)) return () => turn(1)

        if (event.metaKey || event.ctrlKey || event.altKey) return undefined
        const focused = focusedKey() ?? (isMenuOpen ? "" : (current?.id ?? ""))

        if (event.key === "Tab") {
            const ring = isMenuOpen
                ? [...actions.map(({ id }) => id), links.menu]
                : [...entries.map(({ id }) => id), links.previous, links.next, links.menu]
            return () => focus(step(ring, focused, event.shiftKey ? -1 : 1))
        }

        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return undefined
        const delta = event.key === "ArrowDown" ? 1 : -1
        if (isMenuOpen)
            return () =>
                focus(
                    step(
                        actions.map(({ id }) => id),
                        focused,
                        delta
                    )
                )
        if (focused !== current?.id) return () => focus(current?.id)
        return () =>
            select(
                step(
                    thoughts.map(({ id }) => id),
                    focused,
                    delta
                )
            )
    }

    //  Attached anew after every render, so it always sees the current state.
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing) return
            const command = commandFor(event)
            if (!command) return
            event.preventDefault()
            command()
        }
        window.addEventListener("keydown", handleKeyDown)
        return () => window.removeEventListener("keydown", handleKeyDown)
    })

    const className = focusStyle[config.focus]
    //  The inspector needs the full height to show a thought, even beside a compact list.
    const isShort = config.compact && !config.inspector
    const lines = isShort ? config.pageSize : config.pageSize * 2 - 1
    const listWidth = Math.floor((config.measure - TABLE_PIPE_WIDTH) * 0.55)

    const list = (
        // biome-ignore lint/a11y/useAriaPropsSupportedByRole: both of its roles take a label.
        <div
            aria-label={isMenuOpen ? "Actions" : "Thoughts"}
            className={`grid content-start ${config.compact ? "" : "gap-y-line"}`}
            key="list"
            role={isMenuOpen ? "menu" : "listbox"}
            style={{ height: `${lines}lh` }}
            tabIndex={-1}
        >
            {isMenuOpen
                ? actions.map(action => (
                      <ActionRow
                          action={{ ...action, run: () => perform(action) }}
                          className={className}
                          key={action.id}
                          ref={register(action.id)}
                      />
                  ))
                : entries.map(thought => (
                      <ThoughtRow
                          className={className}
                          isCurrent={thought.id === current?.id}
                          isDateShown={!config.inspector}
                          key={thought.id}
                          onFocus={() => setCurrentId(thought.id)}
                          ref={register(thought.id)}
                          thought={thought}
                      />
                  ))}
            {isMenuOpen || thoughts.length ? null : (
                <p className="text-foreground/32-64">No thoughts yet.</p>
            )}
        </div>
    )

    return (
        <Frame
            lines={lines + FOOTER_LINES + (config.inspector ? TABLE_HEADER_LINES : 0)}
            width={config.measure}
        >
            {config.inspector ? (
                <Table
                    lines={lines}
                    widths={{
                        list: listWidth,
                        inspector: config.measure - TABLE_PIPE_WIDTH - listWidth
                    }}
                >
                    {list}
                    <Inspector thought={current} />
                </Table>
            ) : (
                list
            )}

            <footer className="relative flex justify-between pt-line">
                <div className={`flex gap-x-[2ch] ${isMenuOpen ? "invisible" : ""}`}>
                    <ActionLink
                        className={className}
                        label="Previous"
                        onClick={() => turn(-1)}
                        ref={register(links.previous)}
                        shortcut={shortcutText(PREVIOUS)}
                        target={`page:${turnPage(page, count, -1) + 1}`}
                    />
                    <span className="text-foreground/32-64">
                        {page + 1} of {count}
                    </span>
                    <ActionLink
                        className={className}
                        label="Next"
                        onClick={() => turn(1)}
                        ref={register(links.next)}
                        shortcut={shortcutText(NEXT)}
                        target={`page:${turnPage(page, count, 1) + 1}`}
                    />
                </div>

                <ActionLink
                    className={className}
                    label={isMenuOpen ? "Close" : "Actions"}
                    onClick={isMenuOpen ? closeMenu : openMenu}
                    ref={register(links.menu)}
                    shortcut={shortcutText(isMenuOpen ? CLOSE : MENU)}
                    target={isMenuOpen ? "action:close" : "action:menu"}
                />

                <output className="absolute top-full right-0px-rem text-foreground/32-64">
                    {status}
                </output>
            </footer>
        </Frame>
    )
}
