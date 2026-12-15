export type MarkdownConfig = {
    /** What marks the focused row: the renderer's outline, or a background one shade above hover. */
    focus: "ring" | "background"
    /** One thought per line, with no blank line between them. */
    compact: boolean
    /** The focused thought in a second column, divided as a markdown table is. */
    inspector: boolean
    /** Thoughts on a page. The list keeps this height whatever it shows. */
    pageSize: number
    /** The measure, in characters. */
    measure: number
}

/**
 * Save this file and the running app follows. The first three can also be switched from the actions
 * menu, which is remembered until one of them is edited here.
 */
export const markdownConfig: MarkdownConfig = {
    focus: "ring",
    compact: false,
    inspector: false,
    pageSize: 10,
    measure: 96
}
