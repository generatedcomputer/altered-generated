import type { ReactNode } from "react"

type TableProps = {
    /** Each column's inner width, in characters. */
    widths: { list: number; inspector: number }
    /** Lines under the header. */
    lines: number
    children: [ReactNode, ReactNode]
}

const Syntax = ({ children }: { children: string }) => (
    <span aria-hidden="true" className="whitespace-pre text-foreground/32-64">
        {children}
    </span>
)

/**
 * Two columns divided as the renderer draws a table: a header, a delimiter row, and a pipe on every
 * line in the syntax shade.
 */
export function Table({ widths, lines, children: [list, inspector] }: TableProps) {
    const { list: left, inspector: right } = widths
    const pipes = (pipe: string) => <Syntax>{Array(lines).fill(pipe).join("\n")}</Syntax>

    return (
        <>
            <div className="whitespace-pre">
                <Syntax>{"| "}</Syntax>
                {"Thoughts".padEnd(left)}
                <Syntax>{" | "}</Syntax>
                {"Inspector".padEnd(right)}
                <Syntax>{" |"}</Syntax>
            </div>
            <div>
                <Syntax>{`| ${"-".repeat(left)} | ${"-".repeat(right)} |`}</Syntax>
            </div>
            <div
                className="grid"
                style={{
                    gridTemplateColumns: `2ch ${left}ch 3ch ${right}ch 2ch`,
                    height: `${lines}lh`
                }}
            >
                {pipes("| ")}
                {list}
                {pipes(" | ")}
                {inspector}
                {pipes(" |")}
            </div>
        </>
    )
}
