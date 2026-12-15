import type { Ref } from "react"
import { shortcutText } from "../shortcut-text.ts"
import type { Action } from "./use-actions.ts"

type ActionRowProps = { action: Action; className: string; ref: Ref<HTMLButtonElement> }

/** An action in the place of a thought: its name, what it applies to or is set to, and its key. */
export function ActionRow({ action, className, ref }: ActionRowProps) {
    return (
        <button
            className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-[2ch] text-left no-underline! ${className}`}
            onClick={action.run}
            ref={ref}
            role="menuitem"
            tabIndex={-1}
            type="button"
        >
            <span className="truncate">
                {action.title}
                <span className="whitespace-pre">{"  "}</span>
                <span className="text-foreground/32-64">{action.detail}</span>
            </span>

            <code className="bg-foreground/4-64 text-foreground/32-64">
                {`\`${shortcutText(action.shortcut)}\``}
            </code>
        </button>
    )
}
