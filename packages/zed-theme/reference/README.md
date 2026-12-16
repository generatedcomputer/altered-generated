# Comparing versions of the theme

Three fixed views of one generated project, in every theme, so any two versions can be compared side by side. The
images are never committed: this page is what makes them repeatable.

## Versions

| Version | Theme file | What changed |
| --- | --- | --- |
| v1 | `git show 3b0a995:packages/zed-theme/themes/altered.json` | First version: site grays, muted hues for state, bold types and keywords |
| v2 | `git show e128488:packages/zed-theme/themes/altered.json` | No hue, a dimmer and wider low end from the thought editor grid, bold only on functions and types, diffs in grays |
| v3 | `git show 5850a86:packages/zed-theme/themes/altered.json` | Definitions brighter than uses, diffs that only step up, light derived from dark and capped at `#404040`, markdown matched to the renderer |
| v4 | `git show V4_COMMIT:packages/zed-theme/themes/altered.json` | Four themes from one set of steps, and no settings needed. What was Dark is now Darkest |

Up to v3 there were two themes, so `dark` in those images is today's Darkest. The v3 images also used a block of Zed settings
that told TypeScript definitions from calls. Without it, v3 draws calls as brightly as v4 does.

The owner's copies are in `~/Workspace/ingest/altered-zed-theme/<version>/`, if they were kept.

## Take the images

Zed only lets an agent look and click, not type, so every step is a command or a plain click. Wait a few seconds after
each one. Sizes below are for a 1323 by 829 window, which is what Zed opens by default on the owner's Mac.

1. Install the version to capture: redirect its command above into `~/.config/zed/themes/altered.json`. `pnpm zed` puts
   the current one back.
2. Run `create-fixture.sh <folder>/altered-theme-fixture` with a new `<folder>` each time. Zed remembers tabs and panels
   by path, so a reused path does not start clean.
3. `zed -n <path> <path>/src/cursor/decoder.ts`, then click **Trust and Continue**.
4. Set each theme in the `theme` block of `~/.config/zed/settings.json`: `"mode": "light"`, or `"mode": "dark"` with `"dark"`
   naming the theme. Back the file up first and put it back after. A view stays open while the theme changes, so capture all
   of them before moving to the next view.
5. Capture the window, at full resolution and without its shadow: `screencapture -x -o -l <window id> <file>`. The window
   id comes from the computer-use tool's window list.

| File | Get there |
| --- | --- |
| `<theme>-1-code.png` | `zed <path>/src/lib/thoughts.ts`, then `zed <path>/src/cursor/decoder.ts:25` |
| `<theme>-2-diff.png` | Click the git panel icon (last in the status bar), then **View Diff** |
| `<theme>-3-menu.png` | `zed <path>/src/cursor/decoder.ts:25`, click the terminal icon, run the same command again, click the language name |

Close the window when done.

## Not yet seen on screen

Every color below is set from the same tones and covered by the tests, but nobody has looked at it in Zed. Move a line out
when you do. Checked against v4 on Zed 1.32.0.

- **Completion menu and signature help.** No colors of their own: popover, selected row, and syntax tones.
- **Edit predictions:** `predictive`, `created.background`, `deleted.background`.
- **Debugger:** `debugger.accent`, `editor.debugger_active_line.background`.
- **Vim and Helix:** every `vim.*` color.
- **Other people and the agent:** `players` 2 to 8.
- **Git graph lanes:** `accents`. Seen only as bracket colors, and quieted since.
- **Git blame,** and `editor.code_lens.foreground`.
- **Minimap:** `minimap.thumb.*`.
- **Drag and drop:** `drop_target.*`.
- **Guides:** `editor.wrap_guide`, `editor.active_wrap_guide`.
- **Pressed and hovered details:** `element.active`, `ghost_element.active`, `link_text.hover`, `panel.indent_guide_hover`,
  `editor.hover_line_number`, `scrollbar.thumb.hover_background`, `scrollbar.thumb.active_background`.
- **Disabled controls:** `element.disabled`, `ghost_element.disabled`, `icon.disabled`.
- **Focus:** `pane.focused_border`, `border.selected`.
- **Selected text outside the editor:** `element.selection_background`.
- **Statuses:** `success`, `unreachable`, `renamed`.
- **Checked in v2 but not since:** search matches, diagnostics, the markdown preview, the agent and outline panels, HTML,
  CSS, YAML, and shell. Their tones did not change in dark, except that headings and prose did.
- **Dark and Darker** were seen in the three fixed views only. Everything else was checked in Darkest, and the tones are the
  same steps.
- **Light only:** everything checked in v2 but not since, plus JSON, Python, Rust, and TSX, was only checked in Darkest.
- **Go, C, and C++** have never been opened with the theme.

Zed 1.32.0 accepts `icon.placeholder`, `title_bar.inactive_background`, and `version_control.renamed` but draws nothing
with them.
