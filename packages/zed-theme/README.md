# ALTERED for Zed

Two Zed themes, **ALTERED Dark** and **ALTERED Light**, in the marketing site's monochrome look. Generated, and
disclosed as such.

```sh
pnpm zed   # builds themes/altered.json and copies it to ~/.config/zed/themes
```

Zed picks up the change at once. The first time, choose it in Zed: `theme selector: toggle` in the command palette, or in
`settings.json`:

```json
"theme": { "mode": "system", "light": "ALTERED Light", "dark": "ALTERED Dark" }
```

## How it is made

`src/scale.ts` is the site's color system: one background, one foreground, and the foreground mixed over the background
in 64ths. `src/theme.ts` gives each Zed color a step. Change a step there, never in `themes/altered.json`.

| Step | Use |
| --- | --- |
| 4 | Hover, active line, code fill, indent guides |
| 8 | Lines and control outlines, selected rows, search matches, diff fills |
| 16 | Line numbers, links in markdown, ignored files, text selection |
| 32 | The language: keywords, punctuation, comments. Quiet interface text |
| 48 | What flows through it: variables, properties, strings, types. Body text |
| 64 | Names: functions, tags, constants, headings. Active interface text |

Step 8 is the only one the site does not use yet. At 4, a hovered row and a selected row looked the same, and checkbox
outlines and popover edges disappeared.

- **Weight carries the rest of the range:** types and keywords are bold, strings are light. Italic is only an extra, since
  Geist Mono as installed here has no italic files.
- **Hue is only for state:** git status, diffs, errors, warnings, other people's cursors, and terminal colors. The hues
  are Cursor Dark's, evened out to one lightness and one chroma per theme.

## When Zed updates

`src/zed-keys.ts` lists every color Zed 1.32.0 reads. A color a theme leaves out shows one of Zed's stock colors, so after
a Zed update that adds some, add them to the list: the type check then fails until the theme sets them.

## Limits

- Zed marks a whole markdown heading as one token, so `#` is as bright as its text. The site dims it.
- Zed cannot invert selected text, so a selection is a gray fill instead of the site's solid white one.
