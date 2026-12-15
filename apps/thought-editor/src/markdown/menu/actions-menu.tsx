import { type KeyboardEvent, useEffect, useRef } from "react"
import { type Shortcut, shortcutKeys } from "../../keyboard/shortcut.ts"
import { step } from "../list/step.ts"

export type MenuAction = { title: string; shortcut?: Shortcut; run: () => void }

type ActionsMenuProps = { actions: MenuAction[]; onClose: () => void }

/** A code block's surface, opening upwards from the actions line. Its items highlight like the rows. */
export function ActionsMenu({ actions, onClose }: ActionsMenuProps) {
    const menu = useRef<HTMLDivElement>(null)

    const items = () => [...(menu.current?.querySelectorAll("button") ?? [])]

    useEffect(() => {
        menu.current?.querySelector("button")?.focus()
    }, [])

    const handleKeyDown = (event: KeyboardEvent) => {
        const isNext = event.key === "ArrowDown" || (event.key === "Tab" && !event.shiftKey)
        const isPrevious = event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey)

        if (isNext || isPrevious)
            step(items(), document.activeElement as HTMLButtonElement, isNext ? 1 : -1)?.focus()
        else if (event.key === "Escape") onClose()
        else return

        event.preventDefault()
        event.stopPropagation()
    }

    return (
        // The surface is a tint, so it is laid over the page's own background to stay opaque.
        <div
            className="absolute right-0px-rem bottom-full mb-line w-[34ch] bg-background"
            onKeyDown={handleKeyDown}
            ref={menu}
            role="menu"
            tabIndex={-1}
        >
            <div className="grid bg-foreground/4-64 py-line">
                {actions.map(({ title, shortcut, run }) => (
                    <button
                        className="grid cursor-pointer grid-cols-[1fr_auto] px-[2ch] text-left outline-none hover:bg-foreground/4-64 hover:no-underline focus:bg-selection focus:text-background focus:no-underline"
                        key={title}
                        onClick={() => {
                            onClose()
                            run()
                        }}
                        role="menuitem"
                        tabIndex={-1}
                        type="button"
                    >
                        {title}
                        {shortcut ? (
                            <span className="opacity-32-64">{shortcutKeys(shortcut).join("")}</span>
                        ) : null}
                    </button>
                ))}
            </div>
        </div>
    )
}
