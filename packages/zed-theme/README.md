# ALTERED for Zed

Four Zed themes in pure grays: **ALTERED Light**, **Dark**, **Darker**, and **Darkest**. Code recedes, and the names of
functions and types stand out. There is no color, even for git changes. Generated, and disclosed as such.

| Theme | Background |
| --- | --- |
| ALTERED Light | `#fbfbfb` |
| ALTERED Dark | `#202020` |
| ALTERED Darker | `#181818` |
| ALTERED Darkest | `#101010` |

## Install

Copy `themes/altered.json` into `~/.config/zed/themes`, or from this repository:

```sh
pnpm zed   # builds the file and copies it there
```

Then pick one in Zed with `theme selector: toggle`, or follow the system in `settings.json`:

```json
"theme": { "mode": "system", "light": "ALTERED Light", "dark": "ALTERED Darkest" }
```

Nothing else needs setting. The themes were tuned with Geist Mono. Comments and emphasis use italics if your font has them,
and nothing depends on it.

## How it is made

`src/tones.ts` holds twelve steps and, for each theme, where they start and end. `src/theme.ts` gives each Zed color a
step. Change those, never `themes/altered.json`.

**Read `DESIGN.md` before changing anything.** It has the reason for every step and rule, whose call it was, and what was
already tried.

| Step | Light | Dark | Darker | Darkest | Use |
| --- | --- | --- | --- | --- | --- |
| `ground` | `#fbfbfb` | `#202020` | `#181818` | `#101010` | Every surface |
| `hover` | `#f3f3f3` | `#272727` | `#1f1f1f` | `#181818` | Hovered rows, the current line |
| `removed` | `#efefef` | `#2b2b2b` | `#232323` | `#1c1c1c` | Deleted lines |
| `selected` | `#ebebeb` | `#2e2e2e` | `#272727` | `#202020` | Selected rows, search matches, code fill |
| `added` | `#e5e5e5` | `#343434` | `#2d2d2d` | `#262626` | Added lines, changed words in deleted lines |
| `strong` | `#dbdbdb` | `#3e3e3e` | `#363636` | `#303030` | Lines between panels, selected text, changed words in added lines |
| `faint` | `#cbcbcb` | `#4d4d4d` | `#464646` | `#404040` | Punctuation, operators, line numbers, links in markdown, ignored files |
| `quiet` | `#afafaf` | `#6b6b6b` | `#656565` | `#606060` | Keywords, comments, attributes |
| `muted` | `#969696` | `#898989` | `#848484` | `#808080` | Strings, properties, built-in types, interface labels |
| `soft` | `#7e7e7e` | `#a7a7a7` | `#a3a3a3` | `#9f9f9f` | Variables, JSON keys, prose |
| `body` | `#686868` | `#c4c4c4` | `#c2c2c2` | `#bfbfbf` | Types, constants, tags, names known to be in use |
| `bright` | `#404040` | `#ffffff` | `#ffffff` | `#ffffff` | Functions, methods, headings, errors, new files |

## When Zed updates

`src/zed-keys.ts` lists every color Zed 1.32.0 reads. A color a theme leaves out shows one of Zed's stock colors, so after
a Zed update that adds some, add them to the list: the type check then fails until the theme sets them.

## Limits

- TypeScript gives a function the same token where it is defined and where it is called, so both are bright. Python and Go
  tell them apart, so there a call steps back.
- Zed marks a whole markdown heading as one token, so `#` is as bright as its text.
- In a dark theme Zed turns any terminal text below a certain contrast pure white, so the terminal only uses the brighter
  steps. Red is the quietest of them, which reads well in a diff but makes error text quieter than plain text.
- Right after switching between light and dark, the bracket pair at the cursor keeps the old theme's color until the cursor
  moves. Zed saves that color instead of looking it up.

`reference/README.md` has the steps for comparing versions, and the list of colors nobody has seen on screen yet.
