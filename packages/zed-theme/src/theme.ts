import { type Appearance, createScale, type Hue, type Scale, type Step } from "./scale.ts"
import type { ZedColorKey, ZedStatusName } from "./zed-keys.ts"

type SyntaxStyle = {
    color: string
    background_color?: string
    font_style?: "italic"
    font_weight?: number
}

type Player = { cursor: string; background: string; selection: string }

type StatusKey = ZedStatusName | `${ZedStatusName}.background` | `${ZedStatusName}.border`

type ThemeStyle = Record<ZedColorKey | StatusKey, string> & {
    "background.appearance": "opaque"
    accents: string[]
    players: Player[]
    syntax: Record<string, SyntaxStyle>
}

export type Theme = { name: string; appearance: Appearance; style: ThemeStyle }

const createColors = ({
    background,
    transparent,
    black,
    solid,
    overlay,
    hue,
    hueOverlay,
    hueBright
}: Scale): Record<ZedColorKey, string> => ({
    //  One surface everywhere, as on the site. Lines divide it, not shades.
    background,
    "surface.background": background,
    "elevated_surface.background": background,
    "title_bar.background": background,
    "title_bar.inactive_background": background,
    "status_bar.background": background,
    "toolbar.background": background,
    "tab_bar.background": background,
    "tab.active_background": background,
    "tab.inactive_background": background,
    "panel.background": background,
    "panel.overlay_background": background,
    "panel.overlay_hover": solid(4),

    //  Lines. Zed outlines controls with `border`, often faded, so it sits a step above the dividers.
    border: solid(8),
    "border.variant": solid(8),
    "border.disabled": solid(8),
    "border.transparent": transparent,
    "border.focused": solid(32),
    "border.selected": solid(32),
    "panel.focused_border": solid(32),
    "pane.focused_border": solid(32),
    "pane_group.border": solid(8),

    //  Controls. Hover and selection lie over whatever is under them.
    "element.background": background,
    "element.hover": overlay(4),
    "element.active": overlay(16),
    "element.selected": overlay(8),
    "element.disabled": background,
    "element.selection_background": overlay(16),
    "ghost_element.background": transparent,
    "ghost_element.hover": overlay(4),
    "ghost_element.active": overlay(16),
    "ghost_element.selected": overlay(8),
    "ghost_element.disabled": transparent,
    "drop_target.background": overlay(4),
    "drop_target.border": solid(32),

    //  Text and icons: body, then quiet, then off. The accent is the brightest step.
    text: solid(48),
    "text.muted": solid(32),
    "text.placeholder": solid(32),
    "text.disabled": solid(16),
    "text.accent": solid(64),
    icon: solid(48),
    "icon.muted": solid(32),
    "icon.placeholder": solid(32),
    "icon.disabled": solid(16),
    "icon.accent": solid(64),
    "link_text.hover": solid(64),
    "debugger.accent": hue("red"),

    //  The active match is also selected, so the two overlays add up.
    "search.match_background": overlay(8),
    "search.active_match_background": overlay(16),

    "panel.indent_guide": overlay(4),
    "panel.indent_guide_hover": overlay(32),
    "panel.indent_guide_active": overlay(16),

    "scrollbar.thumb.background": overlay(4),
    "scrollbar.thumb.hover_background": overlay(16),
    "scrollbar.thumb.active_background": overlay(16),
    "scrollbar.thumb.border": transparent,
    "scrollbar.track.background": transparent,
    "scrollbar.track.border": transparent,
    "minimap.thumb.background": overlay(4),
    "minimap.thumb.hover_background": overlay(16),
    "minimap.thumb.active_background": overlay(16),
    "minimap.thumb.border": transparent,

    "editor.background": background,
    "editor.foreground": solid(48),
    "editor.gutter.background": background,
    "editor.subheader.background": background,
    "editor.active_line.background": overlay(4),
    "editor.highlighted_line.background": overlay(4),
    "editor.debugger_active_line.background": hueOverlay("yellow", 16),
    "editor.line_number": solid(16),
    "editor.hover_line_number": solid(32),
    "editor.active_line_number": solid(48),
    "editor.code_lens.foreground": solid(32),
    "editor.invisible": solid(16),
    "editor.wrap_guide": solid(4),
    "editor.active_wrap_guide": solid(16),
    "editor.indent_guide": overlay(4),
    "editor.indent_guide_active": overlay(16),
    "editor.document_highlight.read_background": overlay(4),
    "editor.document_highlight.write_background": overlay(16),
    "editor.document_highlight.bracket_background": overlay(16),

    "editor.diff_hunk.added.background": hueOverlay("green", 8),
    "editor.diff_hunk.added.hollow_background": hueOverlay("green", 4),
    "editor.diff_hunk.added.hollow_border": hueOverlay("green", 32),
    "editor.diff_hunk.deleted.background": hueOverlay("red", 8),
    "editor.diff_hunk.deleted.hollow_background": hueOverlay("red", 4),
    "editor.diff_hunk.deleted.hollow_border": hueOverlay("red", 32),

    "version_control.added": hue("green"),
    "version_control.deleted": hue("red"),
    "version_control.modified": hue("yellow"),
    "version_control.renamed": hue("blue"),
    "version_control.conflict": hue("magenta"),
    "version_control.ignored": solid(16),
    "version_control.word_added": hueOverlay("green", 16),
    "version_control.word_deleted": hueOverlay("red", 16),
    "version_control.conflict_marker.ours": hueOverlay("blue", 8),
    "version_control.conflict_marker.theirs": hueOverlay("magenta", 8),

    "terminal.background": background,
    "terminal.ansi.background": background,
    "terminal.foreground": solid(48),
    "terminal.bright_foreground": solid(64),
    "terminal.dim_foreground": solid(32),
    "terminal.ansi.black": black,
    "terminal.ansi.bright_black": solid(32),
    "terminal.ansi.dim_black": solid(16),
    "terminal.ansi.red": hue("red"),
    "terminal.ansi.bright_red": hueBright("red"),
    "terminal.ansi.dim_red": hue("red", 32),
    "terminal.ansi.green": hue("green"),
    "terminal.ansi.bright_green": hueBright("green"),
    "terminal.ansi.dim_green": hue("green", 32),
    "terminal.ansi.yellow": hue("yellow"),
    "terminal.ansi.bright_yellow": hueBright("yellow"),
    "terminal.ansi.dim_yellow": hue("yellow", 32),
    "terminal.ansi.blue": hue("blue"),
    "terminal.ansi.bright_blue": hueBright("blue"),
    "terminal.ansi.dim_blue": hue("blue", 32),
    "terminal.ansi.magenta": hue("magenta"),
    "terminal.ansi.bright_magenta": hueBright("magenta"),
    "terminal.ansi.dim_magenta": hue("magenta", 32),
    "terminal.ansi.cyan": hue("cyan"),
    "terminal.ansi.bright_cyan": hueBright("cyan"),
    "terminal.ansi.dim_cyan": hue("cyan", 32),
    "terminal.ansi.white": solid(48),
    "terminal.ansi.bright_white": solid(64),
    "terminal.ansi.dim_white": solid(32),

    //  Vim and Helix mode labels: solid when typing, quiet when not.
    "vim.normal.background": solid(4),
    "vim.normal.foreground": solid(48),
    "vim.insert.background": solid(64),
    "vim.insert.foreground": background,
    "vim.replace.background": hue("red"),
    "vim.replace.foreground": background,
    "vim.visual.background": solid(32),
    "vim.visual.foreground": background,
    "vim.visual_line.background": solid(32),
    "vim.visual_line.foreground": background,
    "vim.visual_block.background": solid(32),
    "vim.visual_block.foreground": background,
    "vim.helix_normal.background": solid(4),
    "vim.helix_normal.foreground": solid(48),
    "vim.helix_select.background": solid(32),
    "vim.helix_select.foreground": background,
    "vim.helix_jump_label.foreground": hue("red"),
    "vim.yank.background": overlay(16)
})

/** What each status is drawn in: a hue when it must be told apart, a gray step when it recedes. */
const statusColors: Record<ZedStatusName, Hue | Step> = {
    created: "green",
    modified: "yellow",
    deleted: "red",
    renamed: "blue",
    conflict: "magenta",
    ignored: 16,
    hidden: 32,
    unreachable: 32,
    error: "red",
    warning: "yellow",
    success: "green",
    info: 48,
    hint: 32,
    predictive: 32
}

const createStatuses = (scale: Scale): Record<StatusKey, string> =>
    Object.fromEntries(
        Object.entries(statusColors).flatMap(([name, color]) =>
            typeof color === "number"
                ? [
                      [name, scale.solid(color)],
                      [`${name}.background`, scale.overlay(4)],
                      [`${name}.border`, scale.solid(16)]
                  ]
                : [
                      [name, scale.hue(color)],
                      [`${name}.background`, scale.hueOverlay(color, 4)],
                      [`${name}.border`, scale.hue(color, 16)]
                  ]
        )
    ) as Record<StatusKey, string>

/**
 * Zed has eight player slots and fills any a theme leaves out with stock colors. The first is you,
 * the next six are other people in a call, and the last is the agent.
 */
const createPlayers = ({ solid, overlay, hue, hueOverlay }: Scale): Player[] => [
    { cursor: solid(64), background: solid(64), selection: overlay(16) },
    ...(["blue", "magenta", "green", "yellow", "cyan", "red"] as const).map(name => ({
        cursor: hue(name),
        background: hue(name),
        selection: hueOverlay(name, 16)
    })),
    { cursor: solid(32), background: solid(32), selection: overlay(16) }
]

/**
 * Three things carry meaning, brightest to quietest: names (64), what flows through them (48), and
 * the language around them (32). Weight widens the range, since many monospaced fonts, Geist Mono
 * included, ship without italics: italic is only ever an extra.
 */
const createSyntax = (scale: Scale): Record<string, SyntaxStyle> => {
    const name = { color: scale.solid(64) }
    const strongName = { ...name, font_weight: 700 }
    const body = { color: scale.solid(48) }
    const strongBody = { ...body, font_weight: 700 }
    const lightBody = { ...body, font_weight: 300 }
    const language = { color: scale.solid(32) }
    const strongLanguage = { ...language, font_weight: 700 }
    const aside = { ...language, font_style: "italic" } as const
    const link = { color: scale.solid(16), font_weight: 700 }
    const code = { ...language, background_color: scale.overlay(4) }

    return {
        //  Names
        function: name,
        constructor: name,
        tag: name,
        "tag.doctype": language,
        selector: name,
        "selector.pseudo": language,
        type: strongBody,
        "type.builtin": body,
        enum: strongBody,
        variant: strongBody,
        concept: strongBody,
        namespace: body,
        module: body,

        //  What flows through them
        variable: body,
        "variable.parameter": body,
        "variable.special": language,
        "variable.builtin": language,
        property: body,
        primary: body,
        embedded: body,
        text: body,
        string: lightBody,
        "string.escape": strongLanguage,
        "string.regex": language,
        "string.regexp": language,
        "string.special": strongLanguage,
        "string.doc": aside,
        constant: name,
        "constant.builtin": name,
        boolean: name,
        number: name,
        "number.quantifier.regex": language,

        //  The language around them
        keyword: strongLanguage,
        operator: language,
        punctuation: language,
        attribute: language,
        label: language,
        lifetime: language,
        preproc: language,
        comment: aside,
        "comment.doc": aside,
        hint: language,
        predictive: aside,
        error: { color: scale.hue("red") },

        //  Markdown, as the site renders it
        title: strongName,
        "emphasis.strong": strongName,
        emphasis: aside,
        strikethrough: language,
        "text.literal": code,
        link_text: link,
        link_uri: link,
        markup: body,
        "markup.heading": strongName,
        "markup.link": link,

        "diff.plus": { color: scale.hue("green") },
        "diff.minus": { color: scale.hue("red") },
        "diff.delta": { color: scale.hue("yellow") }
    }
}

export const createTheme = (name: string, appearance: Appearance): Theme => {
    const scale = createScale(appearance)

    return {
        name,
        appearance,
        style: {
            "background.appearance": "opaque",
            ...createColors(scale),
            ...createStatuses(scale),
            //  Bracket pairs, indent guides, and git graph lanes cycle through these.
            accents: [scale.solid(48), scale.solid(16), scale.solid(64), scale.solid(32)],
            players: createPlayers(scale),
            syntax: createSyntax(scale)
        }
    }
}

export const themeFamily = {
    $schema: "https://zed.dev/schema/themes/v0.2.0.json",
    name: "ALTERED",
    author: "Generated Computer",
    themes: [createTheme("ALTERED Dark", "dark"), createTheme("ALTERED Light", "light")]
}
