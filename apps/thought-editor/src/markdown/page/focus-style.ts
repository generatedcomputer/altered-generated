import type { MarkdownConfig } from "../config/markdown.config.ts"

/**
 * How anything that takes the focus looks while it is hovered, focused, or current without the focus.
 *
 * @remarks
 * `ring` is the renderer's own `:focus-visible` outline, also shown after a click. `background` uses
 * the classic editor's two steps, as the nearest shades of this scale: 2/64 hovered, and 4/64, a code
 * block's shade, focused.
 */
export const focusStyle: Record<MarkdownConfig["focus"], string> = {
    ring: "hover:bg-foreground/2-64 focus:outline-2 focus:outline-offset-2 focus:outline-accent focus:outline-solid aria-selected:not-focus:bg-foreground/2-64",
    background:
        "outline-none hover:bg-foreground/2-64 focus:bg-foreground/4-64 aria-selected:not-focus:bg-foreground/2-64"
}
