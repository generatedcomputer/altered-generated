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

## Definitions brighter than uses

Zed gives a TypeScript function the same token where it is defined and where it is called, so a theme alone has to draw
both as definitions. TypeScript's language server does know the difference. This in `settings.json` lets Zed ask it, and
leaves every color that is not a function or a type to the theme:

```json
"languages": {
    "TypeScript": { "semantic_tokens": "combined" },
    "TSX": { "semantic_tokens": "combined" },
    "JavaScript": { "semantic_tokens": "combined" }
},
"global_lsp_settings": {
    "semantic_token_rules": [
        { "token_type": "function", "token_modifiers": ["declaration"], "style": ["function.definition"] },
        { "token_type": "function", "style": ["function.call"] },
        { "token_type": "method", "style": ["function.method.call"] },
        { "token_type": "variable" },
        { "token_type": "parameter" },
        { "token_type": "property" },
        { "token_type": "enumMember" }
    ]
}
```

Python and Go separate the two on their own. Rust separates its functions but marks calls with the shared token, so there
both are bright.

## How it is made

`src/tones.ts` is every gray, as a lightness in 64ths: the thought editor grid's ramp, filled in with the marketing
site's steps. `src/theme.ts` gives each Zed color a tone. Change those, never `themes/altered.json`.

Only dark is written down. Light is dark inverted by how light each tone looks, then its levels pulled in to end where the
markdown renderer's light mode does: `#fbfbfb` behind, `#404040` at its darkest.

| Tone | Dark | Light | Use |
| --- | --- | --- | --- |
| `ground` | `#101010` | `#fbfbfb` | Every surface |
| `hover` | `#181818` | `#f3f3f3` | Hovered rows, the current line |
| `removed` | `#1c1c1c` | `#efefef` | Deleted lines |
| `selected` | `#202020` | `#ebebeb` | Selected rows, search matches, code fill |
| `added` | `#262626` | `#e5e5e5` | Added lines, changed words in deleted lines |
| `strong` | `#303030` | `#dbdbdb` | Lines between panels, selected text, changed words in added lines |
| `faint` | `#404040` | `#cbcbcb` | Punctuation, operators, line numbers, links in markdown, ignored files |
| `quiet` | `#606060` | `#afafaf` | Keywords, comments, attributes |
| `muted` | `#808080` | `#969696` | Strings, properties, built-in types, interface labels |
| `soft` | `#9f9f9f` | `#7e7e7e` | Variables, JSON keys, prose |
| `body` | `#bfbfbf` | `#686868` | Functions and types in use, method calls, constants, tags |
| `bright` | `#ffffff` | `#404040` | Functions and types where they are defined, headings, errors, new files |

Four rules hold it together, and the tests check them:

- **Backgrounds stop at `strong` and text starts at `faint`.** A diff, a search match, or a selection can never swallow or
  invert a piece of syntax, because they share no tones.
- **Every state steps up from the ground, never below it.** A deletion is one step, an addition the next, a changed word one
  above its line. Staged changes keep the fill and gain an outline.
- **No hue.** In lists, new files are brightest, changed ones next, and deleted and ignored ones recede.
- **Bold is only for function and type names,** plus what the markdown renderer makes bold. Italic is for comments and
  emphasis.

Bold is weight 600 and prose sits at `soft` because Zed draws text heavier than a browser set to `antialiased`. Measured on
the same line of text, that puts body text, links, and light headings level with the renderer, and dark headings about a
tenth heavier.

## When Zed updates

`src/zed-keys.ts` lists every color Zed 1.32.0 reads. A color a theme leaves out shows one of Zed's stock colors, so after
a Zed update that adds some, add them to the list: the type check then fails until the theme sets them.

## Limits

- Zed marks a whole markdown heading as one token, so `#` is as bright as its text. The site dims it.
- A parameter that holds a function counts as a definition, so a callback is bright where it is declared.
- Right after switching between light and dark, the bracket pair at the cursor keeps the old theme's color until the cursor
  moves. Zed saves that color instead of looking it up.
- In a dark theme Zed turns any terminal text below `soft` pure white, so the terminal only uses `soft`, `body`, and
  `bright`. Red is `soft`, which reads well in a diff but makes error text quieter than plain text.

`reference/README.md` has the steps for comparing versions, and the list of colors nobody has seen on screen yet.
