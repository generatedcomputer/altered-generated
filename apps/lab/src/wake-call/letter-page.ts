import type { Nodes, PhrasingContent } from "mdast"
import { fromMarkdown } from "mdast-util-from-markdown"

/**
 * His letter as a page, in ALTERED's markdown look: the markdown's own marks stay on the page,
 * muted and hidden from screen readers, in Geist Mono on a 64 character measure. The look follows
 * the marketing site in the hand-written repository; this is a small server-side copy, not a port.
 */

const ESCAPES: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}

export const escapeHtml = (text: string): string =>
    text.replace(/[&<>"']/g, char => ESCAPES[char] ?? char)

const mark = (text: string): string =>
    `<span class="mark" aria-hidden="true">${escapeHtml(text)}</span>`

/** Knowledge base letters open with a note for agents, above their first `---` line. */
export const letterBody = (markdown: string): string => {
    const [, ...after] = markdown.split(/^---[ \t]*$/m)
    return (after.length > 0 ? after.join("---") : markdown).trim()
}

/** The title from the note's heading, without what follows it in brackets. */
export const letterTitle = (markdown: string): string =>
    /^#\s+([^(\n]+)/m.exec(markdown)?.[1]?.trim() || "Letter"

const SAFE_LINK = /^(https?:|mailto:)/i

const render = (node: Nodes, source: string): string => {
    const start = node.position?.start.offset ?? 0
    const end = node.position?.end.offset ?? start
    const raw = source.slice(start, end)
    const inline = (children: PhrasingContent[]) =>
        children.map(child => render(child, source)).join("")

    switch (node.type) {
        case "root":
            return node.children.map(child => render(child, source)).join("\n")
        case "paragraph":
            return `<p>${inline(node.children)}</p>`
        case "heading": {
            const tag = `h${Math.min(node.depth, 3)}`
            return `<${tag}>${mark(`${"#".repeat(node.depth)} `)}${inline(node.children)}</${tag}>`
        }
        case "thematicBreak":
            return `<p>${mark(raw)}</p>`
        case "text":
            return escapeHtml(node.value)
        case "strong": {
            const marker = raw.slice(0, 2)
            return `<strong>${mark(marker)}${inline(node.children)}${mark(marker)}</strong>`
        }
        case "emphasis": {
            const marker = raw.slice(0, 1)
            return `<em>${mark(marker)}${inline(node.children)}${mark(marker)}</em>`
        }
        case "inlineCode": {
            const ticks = /^`+/.exec(raw)?.[0] ?? "`"
            return `<code>${mark(ticks)}${escapeHtml(node.value)}${mark(ticks)}</code>`
        }
        case "break":
            return "<br>"
        case "link":
            if (!SAFE_LINK.test(node.url)) return escapeHtml(raw)
            return `<a href="${escapeHtml(node.url)}">${mark("[")}${inline(node.children)}${mark(`](${node.url})`)}</a>`
        default:
            //  Anything else is shown exactly as written rather than guessed at.
            return node.position === undefined ? "" : `<pre>${escapeHtml(raw)}</pre>`
    }
}

export const renderMarkdown = (markdown: string): string => render(fromMarkdown(markdown), markdown)

const STYLE = `
:root{color-scheme:light dark;--fg:light-dark(hsl(0 0% 25%),hsl(0 0% 100%));--bg:light-dark(hsl(0 0% 98.4375%),hsl(0 0% 6.25%));--accent:hsl(30 100% 50%)}
html{background:var(--bg)}
body{margin:0;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-size:calc(13/16*1rem);line-height:1.5;font-variant-ligatures:none;overflow-wrap:anywhere;-webkit-font-smoothing:antialiased;color:color-mix(in srgb,var(--fg) 75%,transparent)}
main{max-width:64ch;margin:0 auto;padding:2lh 2ch 4lh}
@media (min-width:40rem){main{padding:4lh 4ch}}
p,h1,h2,h3,pre{margin:0 0 1lh;font:inherit;white-space:pre-line}
pre{white-space:pre-wrap}
h1,h2,h3,strong{color:var(--fg);font-weight:700}
em{font-style:italic}
code{font:inherit;color:var(--fg)}
a{color:inherit;text-underline-offset:.25em}
.mark{color:color-mix(in srgb,var(--fg) 50%,transparent);font-weight:400}
::selection{background:var(--accent);color:var(--bg)}
audio{display:block;width:100%;margin:0 0 2lh}
`

/** The whole page. Its markdown comes from his private knowledge base, and is escaped all the same. */
export const renderLetterPage = (markdown: string, audioUrl: string | null): string => {
    const title = escapeHtml(letterTitle(markdown))
    const audio =
        audioUrl === null
            ? ""
            : `<audio controls preload="metadata" src="${escapeHtml(audioUrl)}"></audio>`
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;700&display=swap">
<style>${STYLE}</style>
</head>
<body>
<main>
${audio}
${renderMarkdown(letterBody(markdown))}
</main>
</body>
</html>`
}
