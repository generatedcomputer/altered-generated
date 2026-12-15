import type { Ref } from "react"
import type { Thought } from "../../data/model.ts"
import { formatDate } from "./format-date.ts"

type ThoughtRowProps = {
    thought: Thought
    isCurrent: boolean
    onFocus: () => void
    ref: Ref<HTMLDivElement>
}

/**
 * One thought on one line, in the renderer's own shades: the alias is its bold, the content its
 * body text, the date its syntax.
 *
 * @remarks
 * A focused row looks like text selected by dragging, so it takes the `::selection` colours and
 * covers the line only. Hovering uses the code block's background, and so does the current row
 * while the actions hold the focus.
 */
export function ThoughtRow({ thought, isCurrent, onFocus, ref }: ThoughtRowProps) {
    return (
        <div
            aria-selected={isCurrent}
            className="group grid scroll-mt-section scroll-mb-[calc(var(--thoughts-remainder)+6lh)] grid-cols-[minmax(0,1fr)_auto] gap-x-gutter outline-none hover:bg-foreground/4-64 focus:bg-selection focus:text-background aria-selected:not-focus:bg-foreground/4-64"
            onFocus={onFocus}
            ref={ref}
            role="option"
            tabIndex={isCurrent ? 0 : -1}
        >
            <span className="truncate" title={thought.content}>
                {thought.alias ? (
                    <>
                        <strong className="font-bold text-foreground group-focus:text-background">
                            {thought.alias}
                        </strong>{" "}
                    </>
                ) : null}
                {thought.content}
            </span>

            <time
                className="text-foreground/32-64 group-focus:text-background"
                dateTime={new Date(thought.createdAt).toISOString()}
            >
                {formatDate(thought.createdAt)}
            </time>
        </div>
    )
}
