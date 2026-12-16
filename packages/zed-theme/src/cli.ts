import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { themeFamily } from "./theme.ts"

const themeFile = resolve(dirname(fileURLToPath(import.meta.url)), "../themes/altered.json")

writeFileSync(themeFile, `${JSON.stringify(themeFamily, null, 4)}\n`)
process.stdout.write(`Wrote ${themeFile}\n`)

if (process.argv.includes("--install")) {
    const zedThemes = resolve(homedir(), ".config/zed/themes")
    const installedFile = resolve(zedThemes, "altered.json")

    mkdirSync(zedThemes, { recursive: true })
    copyFileSync(themeFile, installedFile)
    process.stdout.write(`Installed ${installedFile}\n`)
}
