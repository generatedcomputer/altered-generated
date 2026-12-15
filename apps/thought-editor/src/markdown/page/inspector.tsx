import type { Thought } from "../../data/model.ts"
import { useStore } from "../../data/store.tsx"
import { formatDate } from "../list/format-date.ts"

/**
 * The focused thought as a markdown file: its facts as frontmatter, its alias as the heading, then
 * its content. Anything taller than the column scrolls inside it.
 */
export function Inspector({ thought }: { thought: Thought | undefined }) {
    const { datasetById } = useStore()
    if (!thought) return <div />

    const datasets = thought.datasetIds.flatMap(id => datasetById.get(id)?.alias ?? [])
    const facts: [string, string][] = [
        ["created", formatDate(thought.createdAt)],
        ["updated", formatDate(thought.updatedAt)],
        ["datasets", datasets.join(", ") || "null"],
        ...thought.attributes.map(({ name, value }): [string, string] => [name, value || "null"])
    ]
    const fence = (
        <div aria-hidden="true" className="text-foreground/32-64">
            ---
        </div>
    )

    return (
        <section
            aria-label="Inspector"
            className="h-full overflow-y-auto overscroll-none [scrollbar-width:none]"
        >
            {fence}
            {facts.map(([name, value], index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two attributes may share a name.
                <div key={index}>
                    <span className="text-foreground/32-64">{name}: </span>
                    <span className={value === "null" ? "text-foreground/16-64" : ""}>{value}</span>
                </div>
            ))}
            {fence}
            <br />
            {thought.alias ? (
                <>
                    <h2 className="font-bold text-foreground">
                        <span aria-hidden="true" className="text-foreground/32-64">
                            {"# "}
                        </span>
                        {thought.alias}
                    </h2>
                    <br />
                </>
            ) : null}
            <p className="whitespace-pre-line text-pretty">{thought.content}</p>
        </section>
    )
}
