import type { Ref } from "react"
import type { Thought } from "../../data/model.ts"
import { formatDate } from "../list/format-date.ts"

type ThoughtRowProps = {
    thought: Thought
    isCurrent: boolean
    /** Off beside the inspector, which shows it. */
    isDateShown: boolean
    className: string
    onFocus: () => void
    ref: Ref<HTMLDivElement>
}

const marker = (
    <span aria-hidden="true" className="text-foreground/32-64">
        **
    </span>
)

/** One thought on one line: the alias as bold markdown, two spaces, the content, two spaces, the date. */
export function ThoughtRow(props: ThoughtRowProps) {
    const { thought, isCurrent, isDateShown, className, onFocus, ref } = props
    return (
        <div
            aria-selected={isCurrent}
            className={`grid cursor-default grid-cols-[minmax(0,1fr)_auto] ${className}`}
            onFocus={onFocus}
            ref={ref}
            role="option"
            tabIndex={isCurrent ? 0 : -1}
        >
            <span className="truncate" title={thought.content}>
                {thought.alias ? (
                    <>
                        <strong className="font-bold text-foreground">
                            {marker}
                            {thought.alias}
                            {marker}
                        </strong>
                        <span className="whitespace-pre">{"  "}</span>
                    </>
                ) : null}
                {thought.content}
            </span>

            {isDateShown ? (
                <time
                    className="pl-[2ch] text-foreground/32-64"
                    dateTime={new Date(thought.createdAt).toISOString()}
                >
                    {formatDate(thought.createdAt)}
                </time>
            ) : null}
        </div>
    )
}
