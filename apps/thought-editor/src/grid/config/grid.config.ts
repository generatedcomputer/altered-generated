import type { ConfigOverrides } from "./schema.ts"

/**
 * Live settings for the grid editor. Save this file while `pnpm dev` runs and the page reloads
 * with them. Every key and its default is in schema.ts; set only what you want to change.
 */
export default {
    header: { paddingTop: 1, paddingBottom: 1 },
    footer: { paddingTop: 1, paddingBottom: 1 },
    list: { gap: 1 , date: "added"},
    inspector: { gap: 1 },
    palette: { gap: 0 },
    selection: { mark: "x", extend: "drag" },
    theme: { mode: "dark" }
} satisfies ConfigOverrides
