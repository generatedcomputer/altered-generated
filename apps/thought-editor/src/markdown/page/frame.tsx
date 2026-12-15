import type { ReactNode } from "react"

/** Room left around the content, on each side. */
const PADDING = { characters: 1, lines: 2 }

type FrameProps = { width: number; lines: number; children: ReactNode }

/**
 * Centres a block of fixed size in the window, and never scrolls. A window that cannot hold it shows
 * a message instead.
 *
 * @remarks
 * The size comes from the config, and a container query cannot read a variable, so the rule is
 * written here.
 */
export function Frame({ width, lines, children }: FrameProps) {
    const needed = {
        characters: width + PADDING.characters * 2,
        lines: lines + PADDING.lines * 2
    }
    const tooSmall = `(width < ${needed.characters}ch) or (height < ${needed.lines}lh)`

    return (
        <main className="h-dvh [container-type:size]">
            <style>
                {`.frame-message { display: none }
                @container ${tooSmall} {
                    .frame-message { display: grid }
                    .frame-content { display: none }
                }`}
            </style>

            <div className="frame-content grid h-full place-content-center">
                <div style={{ width: `${width}ch` }}>{children}</div>
            </div>

            <p className="frame-message h-full place-content-center px-gutter text-center text-foreground/32-64">
                _The window is too small. Please make it bigger._
            </p>
        </main>
    )
}
