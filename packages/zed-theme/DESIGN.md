# Why the themes look the way they do

The record behind ALTERED Light, Dark, Darker, and Darkest: every rule, why it exists, and what was tried and dropped.
Read it before changing a color, and update it in the same commit. `README.md` is for people who use the themes.

Each rule says where it comes from, which tells you how freely it can move:

- **Asked:** the owner's call, with its decision id. Change it only with the owner.
- **Measured:** a number from a comparison. Repeat the measurement before changing it.
- **Zed:** forced by how Zed works, as of 1.32.0. Check whether it still holds before relying on it.
- **Chosen:** an agent's pick that nobody objected to. Yours to improve, with a reason.

## The idea

Code is denser than prose, so most of it should recede. What is left bright is what you scan for: the names of functions
and types. There is no color at all, so weight and lightness do everything, and a state such as a diff has to be readable
from lightness alone.

Two designs feed it: the marketing site's markdown renderer (its monochrome palette, its 64ths, its light mode) and the
thought editor's grid (its dim low end, down to `#404040`).

## Rules for everything

1. **It works alone.** No setting, extension, or font is needed to get the intended look. *Asked, D391.* Version 3 needed a
   block in `settings.json` for one effect, and that was removed.
2. **No hue, anywhere.** Not for git, errors, or the terminal. *Asked, D389.*
3. **Backgrounds and text share no tones.** Backgrounds stop at `strong`, text starts at `faint`, so no state can hide or
   invert a piece of syntax. *Asked, D389 and D390.*
4. **States step up from the ground, never below it.** *Asked, D390.*
5. **Bold is for function and type names only,** plus what the markdown renderer makes bold. Never keywords. *Asked, D389.*
   Italic is for asides, comments and emphasis, and never carries meaning alone, since many fonts have none. *Chosen.*
6. **Every color Zed reads is set.** One left out shows a stock color. *Asked, D388.* `src/zed-keys.ts` enforces it.
7. **Few steps.** Add one only when two things that must differ cannot, and write down which. *Asked, D388.*
8. **The proper solution beats a stated preference** when a preference would hurt the system or another language. *Asked,
   D390.* Say so when it happens.

## The steps

Lightness in 64ths, as Darkest has them. The numbers are in `src/tones.ts`.

| Step | 64ths | Why it exists |
| --- | --- | --- |
| `ground` | 4 | The site's and the grid's background |
| `hover` | 6 | The grid's hover. Also the current line, so it stays under every diff |
| `removed` | 7 | One step up from the ground. *Asked, D390* |
| `selected` | 8 | The grid's cursor row. A selected row has to differ from a hovered one |
| `added` | 9.5 | One step up from `removed`. Not a whole number so that ground, removed, added, and strong look evenly spaced |
| `strong` | 12 | The highest background, and every line. At 8, popovers lost their edge over code and checkboxes vanished |
| `faint` | 16 | The grid's faintest text, and the site's link gray. *Asked, D389* |
| `quiet` | 24 | Punctuation can barely show, but keywords and comments are words and have to be read. *Chosen* |
| `muted` | 32 | The grid's label gray |
| `soft` | 40 | Between labels and body, so variables do not compete with names |
| `body` | 48 | The site's body step |
| `bright` | 64 | Reserved for what matters most on screen |

## The four themes

A theme is two numbers: its ground and its brightest text. The steps are placed between them by how light they look (CIE
lightness), not by raw value, so a step feels the same size on every ground. Darkest is the ramp exactly as written.

| Theme | Ground | Brightest | Why |
| --- | --- | --- | --- |
| Light | `#fbfbfb` | `#404040` | The markdown renderer's light ends. Black was too harsh, most of all in bold. *Asked, D390* |
| Dark | `#202020`, 12.5% | `#ffffff` | *Asked, D391* |
| Darker | `#181818`, 9.375% | `#ffffff` | *Asked, D391* |
| Darkest | `#101010`, 6.25% | `#ffffff` | The site's and the grid's ground. Was called Dark up to version 3 |

No theme has an exception of its own. If one needs a tweak, first ask whether the ramp is wrong for all of them. If it is
really only that theme, add the exception to `src/tones.ts` and the reason here.

## Syntax

| Tokens | Tone | Bold | Why |
| --- | --- | --- | --- |
| Punctuation, operators | `faint` | | Structure you see without reading. *Asked, D389* |
| Keywords, attributes, labels, `this` | `quiet` | | The language around your code, not your code |
| Comments | `quiet` | | Beside the code rather than part of it. Italic separates them from keywords |
| Strings, properties, built-in types | `muted` | | Details of a thing already named |
| Variables, namespaces, JSON keys | `soft` | | The neutral middle. A plain `const` is never emphasized. *Asked, D390* |
| Constants, numbers, booleans, tags | `body` | | Fixed values and markup you look for |
| Types | `body` | yes | *Asked, D389* |
| Functions | `bright` | yes | The strongest anchors. *Asked, D389* |
| Methods | `bright` | | Functions too, but they hang off something, so not bold. *Asked, D390* |

JSON keys sit one step above their values because both would otherwise be strings in one tone. YAML keys share the token
that objects in code use, so they stay `muted`. *Zed.*

### Definitions and uses

The wish is that a name is brightest where it is defined and steps back to `body` where it is used, keeping its weight.
*Asked, D390.* A theme can only do that where Zed's grammar gives the two different tokens:

| Language | Functions | Types |
| --- | --- | --- |
| Python, Go | told apart | told apart |
| Rust | definitions have a token, calls share the general one | same token |
| TypeScript, TSX, JavaScript, C | same token | same token |
| C++ | mostly the same token | same token |

So the rule is: **a token that can only be a use steps back, and one that could be either keeps its full emphasis.** A
shared function token is drawn as a definition, since losing a definition costs more than lifting a call. A shared type
token is drawn as a use, since types are used far more often than they are defined and would fill the page with white.

Do not even this out by dimming Python and Go to match, or by asking people to change settings. The styles for
`type.definition` and its relatives also match the names in Zed's own rules for language servers, so anyone who turns on
`semantic_tokens` gets type definitions lifted for free.

## States

- **Diffs:** deletion, addition, changed word, each one step up. In a deleted line the changed word takes the addition's
  step. *Asked, D390.* Staged changes keep the same fill and gain an outline, so the fill always means the same thing.
  *Chosen.*
- **File lists:** plain is `muted`, changed is `body`, new and conflicted are `bright`, deleted is `quiet`, ignored is
  `faint`. The distance from plain is the message. Conflicts share `bright` with new files because Zed also gives them an
  icon and a section. *Chosen.*
- **Errors and warnings:** `bright` and `soft` underlines. Zed adds an icon in lists. *Chosen.*
- **Search:** matches are `selected`, the current one `strong`. *Chosen.*
- **One line tone,** `strong`, for every divider, outline, and popover edge. *Chosen.*
- **Cursors of other people** get separate grays, the weakest spot of having no hue. Zed also shows their names. *Chosen.*

### Terminal

Zed enforces a minimum contrast there, and in dark themes a bug in that code turns text below it pure white instead of
just light enough. So no terminal color may sit below `soft`. *Zed*, and tested with Zed's own formula. Within that, green
is `bright` and red is `soft`, so a diff reads as it does in the editor. The cost is that error text is quieter than plain
text. *Chosen.*

## Markdown

It should look like the marketing site's renderer. *Asked, D390.*

- **Zed draws text heavier than the site,** which is set to `antialiased`. On one line of the same text, at the same gray,
  Zed put down about 30% more ink for body text and 20% more for headings. *Measured, 2026-12-16, Geist Mono.*
- So prose is `soft` instead of `body`, and bold is weight 600 instead of 700. Body text in dark then lands within 1% of
  the site, links in dark and headings in light are equal, and headings in dark are about 12% heavier.
- **Links are one color from bracket to bracket,** `faint` and bold, as on the site.
- Headings cannot have a dim `#`, since Zed marks the whole line as one token. *Zed.*

## Tried and dropped

| Tried | Version | Why it went |
| --- | --- | --- |
| Muted hues for git, errors, and the terminal | 1 | No hue at all. D389 |
| Bold keywords | 1 | Not wanted: bold belongs to names. D389 |
| Light-weight strings | 1 | A third weight for little gain |
| Keywords and punctuation at 32, variables at 48 | 1 | Too bright, no range at the low end. D389 |
| Lines at 8 | 2 | Popovers lost their edge, checkboxes vanished |
| Deletions darker than the ground | 2 | States only step up. D390 |
| Light as a second hand-written column, down to `#101010` | 2 | Too harsh, and it drifted from dark. D390 |
| A settings block so TypeScript tells definitions from calls | 3 | It worked, but a theme has to stand alone. D391 |

## Changing something

1. Find the rule here. If it is *Asked*, take it to the owner first.
2. Prefer changing what a token or state means (`src/theme.ts`) over moving a step (`src/tones.ts`), which moves everything
   in four themes.
3. Change all four themes by one rule. Never tune one by hand.
4. Run the tests, then `pnpm zed`, and look at it: `reference/README.md` has the steps and the list of colors nobody has
   seen yet.
5. Update this file, including *Tried and dropped*, in the same commit.
