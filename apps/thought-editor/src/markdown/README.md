# Markdown editor (`/markdown`)

The thought list drawn as a page of markdown (D384). Generated. A third page beside the classic editor at `/` and the grid at
`/grid`, over the same IndexedDB thoughts. The Mac shell opens here.

Run it with `pnpm --filter @opus/thought-editor dev`, then open <http://localhost:5173/markdown>.

## The look

`styles/` is the marketing site's markdown renderer styles, copied unchanged from `apps/web-marketing-experimental/src/styles` on
`feat/refine-mktg-web` (commit `dbb02e12f`) in the hand-written repository. The one edit is the font name in
`typography/implementation.css`. Change the look there first and copy it across.

| In the list | In the renderer |
| --- | --- |
| Alias | Bold: full foreground, weight 700 |
| Content | Body text: 48/64 |
| Date, status | Syntax and emphasis: 32/64 |
| Focused row, menu item, actions | Text selected by dragging (`::selection`), one line tall |
| Hovered row, or the current row while focus is elsewhere | A code block's background: 4/64 |
| Menu | A code block |
| `[Actions](action:menu)` | An action link |

Geist Mono 13px, 1.5 line height, a 64ch measure, one blank line between thoughts. `markdown.html` pins the dark scheme and the
monochrome palette through the renderer's own two attributes; set `data-preference-palette="color"` for the orange.

Content that does not fit its line is cut by CSS only; hovering shows all of it, and Copy Content copies all of it.

## Keys

| Key | Does |
| --- | --- |
| Tab, Shift-Tab | Next or previous thought, then Actions, then round again |
| Down, Up | Next or previous thought |
| Enter or Space on Actions | Opens the menu; Escape closes it |
| Ctrl-1, Ctrl-2, Ctrl-3 | Classic, grid, markdown, from any of the three |
