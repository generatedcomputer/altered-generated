import type { Ref } from "react"

type ActionLinkProps = {
    label: string
    shortcut: string
    /** What the link points at, e.g. `action:menu`. */
    target: string
    className: string
    onClick: () => void
    ref: Ref<HTMLButtonElement>
}

/** A button written as the renderer's action link, with its key as inline code in the label. */
export function ActionLink({ label, shortcut, target, className, onClick, ref }: ActionLinkProps) {
    return (
        <button
            className={`cursor-pointer whitespace-pre font-bold text-accent ${className}`}
            onClick={onClick}
            ref={ref}
            tabIndex={-1}
            type="button"
        >
            {`[${label} \`${shortcut}\`](${target})`}
        </button>
    )
}
