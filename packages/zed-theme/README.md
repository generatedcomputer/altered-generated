# ALTERED for Zed

Two Zed themes, **ALTERED Dark** and **ALTERED Light**, in pure grays. Generated, and disclosed as such.

```sh
pnpm zed   # builds themes/altered.json and copies it to ~/.config/zed/themes
```

Zed picks up the change at once. The first time, choose it in Zed: `theme selector: toggle` in the command palette, or in
`settings.json`:

```json
"theme": { "mode": "system", "light": "ALTERED Light", "dark": "ALTERED Dark" }
```

## How it is made

`src/tones.ts` is every gray, as a lightness in 64ths: the thought editor grid's ramp, filled in with the marketing
site's steps, with light as its inverse. `src/theme.ts` gives each Zed color a tone. Change those, never
`themes/altered.json`.

| Tone | Dark | Use |
| --- | --- | --- |
| `sunk` | `#040404` | Deleted lines |
| `ground` | `#101010` | Every surface |
| `hover` | `#181818` | Hovered rows, the current line |
| `selected` | `#202020` | Selected rows, added lines, search matches, code fill |
| `strong` | `#303030` | Lines between panels, selected text, changed words in added lines |
| `faint` | `#404040` | Punctuation, operators, line numbers, ignored files, placeholders |
| `quiet` | `#606060` | Keywords, comments, attributes |
| `muted` | `#808080` | Strings, properties, built-in types, interface labels |
| `soft` | `#9f9f9f` | Variables |
| `body` | `#bfbfbf` | Types, methods, constants, tags, prose |
| `bright` | `#ffffff` | Functions, headings, errors, new files |

Three rules hold it together, and the tests check them:

- **Backgrounds stop at `strong` and text starts at `faint`.** A diff, a search match, or a selection can never swallow or
  invert a piece of syntax, because they share no tones.
- **No hue.** Additions rise from the ground and deletions sink below it. In lists, new files are brightest, changed ones
  next, and deleted and ignored ones recede.
- **Bold is only for function and type names,** plus what markdown makes bold. Italic is for comments and emphasis.

## When Zed updates

`src/zed-keys.ts` lists every color Zed 1.32.0 reads. A color a theme leaves out shows one of Zed's stock colors, so after
a Zed update that adds some, add them to the list: the type check then fails until the theme sets them.

## Limits

- Zed marks a whole markdown heading as one token, so `#` is as bright as its text. The site dims it.
- Zed gives a function's definition and its calls the same token, so both are bold. Method calls have their own and are not.
- In a dark theme Zed turns any terminal text below `soft` pure white, so the terminal only uses `soft`, `body`, and
  `bright`. Red is `soft`, which reads well in a diff but makes error text quieter than plain text.

`reference/README.md` has the steps for comparing versions, and the list of colors nobody has seen on screen yet.
