# Markdown editor (`/markdown`)

The thought list drawn as a page of markdown (D384, D387). Generated. A third page beside the classic editor at `/` and the
grid at `/grid`, over the same IndexedDB thoughts. The Mac shell opens here. Run it with `pnpm shell` (in the Mac app), or
`pnpm --filter @opus/thought-editor dev` and open <http://localhost:5173/markdown>.

## Settings: `config/markdown.config.ts`

Save the file and the running app follows. The first three also switch from the app, which remembers the switch until one
of the three is edited in the file.

| Setting | Values | In the app |
| --- | --- | --- |
| `focus` | `ring` (the renderer's outline), `background` (one shade above hover) | Ctrl-F |
| `compact` | `false` leaves a blank line between thoughts | Ctrl-D |
| `inspector` | The focused thought in a second column | Cmd-I |
| `pageSize` | Thoughts on a page, 10 | |
| `measure` | Width in characters, 96 (the renderer's is 64) | |

## Keys

In the Mac app, Cmd works in place of Ctrl.

| Key | Does |
| --- | --- |
| Down, Up | Next or previous thought, on to the next page |
| Tab, Shift-Tab | Round the page's thoughts, then the links under them |
| Right, Left | Next or previous page; Left from the first page is the last |
| Cmd-K | Puts the actions in the list's place, or the list back |
| Escape | Closes the actions; with nothing open, hides the Mac app |
| Cmd-C | Copies the thought's content, or the text selected by dragging |
| Ctrl-1, Ctrl-2, Ctrl-3 | Classic, grid, markdown, from any of the three |

## The look

`styles/` is the marketing site's markdown renderer styles, copied unchanged from
`apps/web-marketing-experimental/src/styles` on `feat/refine-mktg-web` (commit `dbb02e12f`) in the hand-written repository.
The one edit is the font name in `typography/implementation.css`. Change the look there first and copy it across.

| Here | In the renderer |
| --- | --- |
| Alias | Bold with its asterisks |
| Content | Body text: 48/64 |
| Date, setting values, status | Syntax and emphasis: 32/64 |
| Links under the list | Action links, with the key as inline code in the label |
| Keys in the actions | Inline code |
| Inspector | A table's pipes and delimiter row; frontmatter, then a heading and text |
| Focus `ring` | `:focus-visible` |
| Focus `background` | 4/64, a code block's shade; hover is 2/64. Nearest to the classic editor's 12.5% and 9.4% |

The list has one fixed height, so pages, actions, and short pages never move anything, and the page itself never scrolls. A
window too small for it shows a message. Content that does not fit its line is cut by CSS only; hovering, the inspector, and
Copy Content give all of it.
