import { createTones, type Tone, type Tones, type Variant, variants } from "./tones.ts"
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

type Theme = { name: string; appearance: "dark" | "light"; style: ThemeStyle }

const createColors = (tones: Tones): Record<ZedColorKey, string> => ({
    //  One surface everywhere. Lines divide it, not shades.
    background: tones.ground,
    "surface.background": tones.ground,
    "elevated_surface.background": tones.ground,
    "title_bar.background": tones.ground,
    "title_bar.inactive_background": tones.ground,
    "status_bar.background": tones.ground,
    "toolbar.background": tones.ground,
    "tab_bar.background": tones.ground,
    "tab.active_background": tones.ground,
    "tab.inactive_background": tones.ground,
    "panel.background": tones.ground,
    "panel.overlay_background": tones.ground,
    "panel.overlay_hover": tones.hover,

    //  One line everywhere. Any quieter and popovers lose their edge over code.
    border: tones.strong,
    "border.variant": tones.strong,
    "border.disabled": tones.strong,
    "border.transparent": tones.transparent,
    "border.focused": tones.quiet,
    "border.selected": tones.quiet,
    "panel.focused_border": tones.quiet,
    "pane.focused_border": tones.quiet,
    "pane_group.border": tones.strong,

    "element.background": tones.ground,
    "element.hover": tones.hover,
    "element.active": tones.strong,
    "element.selected": tones.selected,
    "element.disabled": tones.ground,
    "element.selection_background": tones.veil(8),
    "ghost_element.background": tones.transparent,
    "ghost_element.hover": tones.hover,
    "ghost_element.active": tones.strong,
    "ghost_element.selected": tones.selected,
    "ghost_element.disabled": tones.transparent,
    "drop_target.background": tones.veil(4),
    "drop_target.border": tones.quiet,

    text: tones.body,
    "text.muted": tones.muted,
    "text.placeholder": tones.faint,
    "text.disabled": tones.faint,
    "text.accent": tones.bright,
    icon: tones.body,
    "icon.muted": tones.muted,
    "icon.placeholder": tones.faint,
    "icon.disabled": tones.faint,
    "icon.accent": tones.bright,
    "link_text.hover": tones.bright,
    "debugger.accent": tones.bright,

    "search.match_background": tones.selected,
    "search.active_match_background": tones.strong,

    "panel.indent_guide": tones.selected,
    "panel.indent_guide_hover": tones.quiet,
    "panel.indent_guide_active": tones.strong,

    "scrollbar.thumb.background": tones.veil(4),
    "scrollbar.thumb.hover_background": tones.veil(8),
    "scrollbar.thumb.active_background": tones.veil(8),
    "scrollbar.thumb.border": tones.transparent,
    "scrollbar.track.background": tones.transparent,
    "scrollbar.track.border": tones.transparent,
    "minimap.thumb.background": tones.veil(4),
    "minimap.thumb.hover_background": tones.veil(8),
    "minimap.thumb.active_background": tones.veil(8),
    "minimap.thumb.border": tones.transparent,

    "editor.background": tones.ground,
    "editor.foreground": tones.soft,
    "editor.gutter.background": tones.ground,
    "editor.subheader.background": tones.ground,
    "editor.active_line.background": tones.hover,
    "editor.highlighted_line.background": tones.selected,
    "editor.debugger_active_line.background": tones.strong,
    "editor.line_number": tones.faint,
    "editor.hover_line_number": tones.quiet,
    "editor.active_line_number": tones.body,
    "editor.code_lens.foreground": tones.quiet,
    "editor.invisible": tones.faint,
    "editor.wrap_guide": tones.selected,
    "editor.active_wrap_guide": tones.strong,
    "editor.indent_guide": tones.selected,
    "editor.indent_guide_active": tones.strong,
    "editor.document_highlight.read_background": tones.selected,
    "editor.document_highlight.write_background": tones.selected,
    "editor.document_highlight.bracket_background": tones.strong,

    //  A deletion is one step up from the ground, an addition one more, and a changed word one step up
    //  from its line. Staged changes keep their fill and get an outline.
    "editor.diff_hunk.added.background": tones.added,
    "editor.diff_hunk.added.hollow_background": tones.added,
    "editor.diff_hunk.added.hollow_border": tones.quiet,
    "editor.diff_hunk.deleted.background": tones.removed,
    "editor.diff_hunk.deleted.hollow_background": tones.removed,
    "editor.diff_hunk.deleted.hollow_border": tones.faint,

    "version_control.added": tones.body,
    "version_control.modified": tones.muted,
    "version_control.deleted": tones.faint,
    "version_control.renamed": tones.muted,
    "version_control.conflict": tones.bright,
    "version_control.ignored": tones.faint,
    "version_control.word_added": tones.strong,
    "version_control.word_deleted": tones.added,
    "version_control.conflict_marker.ours": tones.added,
    "version_control.conflict_marker.theirs": tones.removed,

    //  Nothing here sits below `soft`: in a dark theme Zed turns quieter terminal text pure white. Red is
    //  quieter than plain text and green brighter, so a diff reads the same way here as in the editor.
    "terminal.background": tones.ground,
    "terminal.ansi.background": tones.ground,
    "terminal.foreground": tones.body,
    "terminal.bright_foreground": tones.bright,
    "terminal.dim_foreground": tones.soft,
    "terminal.ansi.black": tones.ground,
    "terminal.ansi.bright_black": tones.soft,
    "terminal.ansi.dim_black": tones.soft,
    "terminal.ansi.red": tones.soft,
    "terminal.ansi.bright_red": tones.body,
    "terminal.ansi.dim_red": tones.soft,
    "terminal.ansi.green": tones.bright,
    "terminal.ansi.bright_green": tones.bright,
    "terminal.ansi.dim_green": tones.body,
    "terminal.ansi.yellow": tones.body,
    "terminal.ansi.bright_yellow": tones.bright,
    "terminal.ansi.dim_yellow": tones.soft,
    "terminal.ansi.blue": tones.soft,
    "terminal.ansi.bright_blue": tones.body,
    "terminal.ansi.dim_blue": tones.soft,
    "terminal.ansi.magenta": tones.soft,
    "terminal.ansi.bright_magenta": tones.body,
    "terminal.ansi.dim_magenta": tones.soft,
    "terminal.ansi.cyan": tones.body,
    "terminal.ansi.bright_cyan": tones.bright,
    "terminal.ansi.dim_cyan": tones.soft,
    "terminal.ansi.white": tones.body,
    "terminal.ansi.bright_white": tones.bright,
    "terminal.ansi.dim_white": tones.soft,

    "vim.normal.background": tones.selected,
    "vim.normal.foreground": tones.body,
    "vim.insert.background": tones.bright,
    "vim.insert.foreground": tones.ground,
    "vim.replace.background": tones.body,
    "vim.replace.foreground": tones.ground,
    "vim.visual.background": tones.muted,
    "vim.visual.foreground": tones.ground,
    "vim.visual_line.background": tones.muted,
    "vim.visual_line.foreground": tones.ground,
    "vim.visual_block.background": tones.muted,
    "vim.visual_block.foreground": tones.ground,
    "vim.helix_normal.background": tones.selected,
    "vim.helix_normal.foreground": tones.body,
    "vim.helix_select.background": tones.muted,
    "vim.helix_select.foreground": tones.ground,
    "vim.helix_jump_label.foreground": tones.bright,
    "vim.yank.background": tones.strong
})

/**
 * A plain file in a list is `muted`, so a status reads by how far it stands out: new and conflicted
 * files most, then changed ones, while deleted and ignored files recede. Zed marks conflicts with an
 * icon and a section of their own as well.
 */
const statusTones: Record<ZedStatusName, Tone> = {
    conflict: "bright",
    created: "bright",
    modified: "body",
    renamed: "body",
    deleted: "quiet",
    ignored: "faint",
    hidden: "quiet",
    unreachable: "faint",
    error: "bright",
    warning: "soft",
    success: "body",
    info: "muted",
    hint: "quiet",
    predictive: "quiet"
}

const statusBackgrounds: Record<string, Tone> = { created: "added", deleted: "removed" }

const createStatuses = (tones: Tones): Record<StatusKey, string> =>
    Object.fromEntries(
        Object.entries(statusTones).flatMap(([name, tone]) => [
            [name, tones[tone]],
            [`${name}.background`, tones[statusBackgrounds[name] ?? "selected"]],
            [`${name}.border`, tones.strong]
        ])
    ) as Record<StatusKey, string>

/**
 * Zed has eight player slots and fills any a theme leaves out with stock colors. The first is you,
 * the next six are other people in a call, and the last is the agent.
 */
const createPlayers = (tones: Tones): Player[] =>
    (["bright", "body", "muted", "soft", "quiet", "body", "muted", "soft"] as const).map(
        (tone, index) => ({
            cursor: tones[tone],
            background: tones[tone],
            selection: index === 0 ? tones.strong : tones.selected
        })
    )

/** Zed draws text heavier than the site does, so its 600 looks like the site's 700. */
const bold = 600

/**
 * Quietest first: punctuation barely shows, the language around your code is quiet, and what you wrote
 * is in the middle. Functions and types stand out, and only they are bold. Italic is for asides.
 *
 * A name Zed can tell is a definition is brightest, and one it can tell is a use steps back. Where it
 * cannot tell, a function counts as a definition and a type as a use. The reasons are in DESIGN.md.
 */
const createSyntax = (tones: Tones): Record<string, SyntaxStyle> => {
    const structure = { color: tones.faint }
    const language = { color: tones.quiet }
    const aside = { ...language, font_style: "italic" } as const
    const detail = { color: tones.muted }
    const value = { color: tones.soft }
    const standout = { color: tones.body }
    const used = { ...standout, font_weight: bold }
    const defined = { color: tones.bright, font_weight: bold }
    const link = { ...structure, font_weight: bold }

    return {
        punctuation: structure,
        operator: structure,

        keyword: language,
        preproc: language,
        label: language,
        lifetime: language,
        attribute: language,
        constructor: language,
        "variable.special": language,
        "variable.builtin": language,
        "selector.pseudo": language,
        "tag.doctype": language,
        hint: language,
        comment: aside,
        "comment.doc": aside,
        predictive: aside,

        string: detail,
        "string.escape": language,
        "string.special": language,
        "string.doc": aside,
        property: detail,
        "property.json_key": value,
        "type.builtin": detail,

        variable: value,
        primary: value,
        embedded: value,
        namespace: value,
        module: value,

        tag: standout,
        selector: standout,
        constant: standout,
        boolean: standout,
        number: standout,
        "number.quantifier.regex": detail,

        function: defined,
        "function.definition": defined,
        "function.call": used,
        "function.builtin": standout,
        "function.special": standout,
        "function.special.definition": defined,
        "function.method": { color: tones.bright },
        "function.method.call": standout,
        "function.decorator": value,
        "function.kwargs": detail,

        type: used,
        "type.definition": defined,
        "type.class.definition": defined,
        "type.parameter.definition": used,
        enum: used,
        variant: standout,
        concept: used,

        //  Markdown, as the site renders it: a link is one color from bracket to bracket.
        text: value,
        markup: value,
        title: defined,
        "markup.heading": defined,
        "emphasis.strong": defined,
        emphasis: { ...detail, font_style: "italic" },
        strikethrough: language,
        "text.literal": { ...detail, background_color: tones.selected },
        link_text: link,
        link_uri: link,
        "markup.link": link,

        error: { color: tones.bright },
        "diff.plus": { color: tones.bright },
        "diff.minus": language,
        "diff.delta": detail
    }
}

const createTheme = (variant: Variant): Theme => {
    const tones = createTones(variant)

    return {
        name: `ALTERED ${variant}`,
        appearance: variants[variant].appearance,
        style: {
            "background.appearance": "opaque",
            ...createColors(tones),
            ...createStatuses(tones),
            //  Bracket pairs and git graph lanes cycle through these.
            accents: [tones.soft, tones.quiet, tones.body, tones.faint],
            players: createPlayers(tones),
            syntax: createSyntax(tones)
        }
    }
}

export const themeFamily = {
    $schema: "https://zed.dev/schema/themes/v0.2.0.json",
    name: "ALTERED",
    author: "Generated Computer",
    themes: [
        createTheme("Light"),
        createTheme("Dark"),
        createTheme("Darker"),
        createTheme("Darkest")
    ]
}
