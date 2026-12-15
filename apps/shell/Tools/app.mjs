//  Builds the Mac app, installs it in Applications, and starts it. Shared by `pnpm shell` and
//  `pnpm menubar run`.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, rmSync } from "node:fs"
import { resolve } from "node:path"

const SHELL = resolve(import.meta.dirname, "..")
const NAME = "ALTERED (Generated).app"
const BUNDLE_ID = "com.rileybarabash.altered-shell"
/** The `.noindex` ending keeps the build's own copy out of Spotlight, so only the installed app shows. */
const DERIVED = "build/DerivedData.noindex"
const BUILT = resolve(SHELL, DERIVED, "Build/Products/Debug", NAME)

/** The installed app: the one copy that runs. */
export const APP = `/Applications/${NAME}`

export const say = line => process.stdout.write(`${line}\n`)

export function fail(message) {
    process.stderr.write(`${message}\n`)
    process.exit(1)
}

/** The signing team: the environment, or the one the last generated project used. */
function team() {
    const { ALTERED_TEAM } = process.env
    if (ALTERED_TEAM) return ALTERED_TEAM
    const project = resolve(SHELL, "AlteredShell.xcodeproj/project.pbxproj")
    const found =
        existsSync(project) &&
        readFileSync(project, "utf8").match(/DEVELOPMENT_TEAM = "?([A-Z0-9]{10})/)
    if (!found)
        fail("Set ALTERED_TEAM to your team id (Xcode, Settings, Accounts), then run again.")
    return found[1]
}

export function build() {
    const env = { ...process.env, ALTERED_TEAM: team() }
    const options = { cwd: SHELL, env, stdio: "inherit" }
    execFileSync("xcodegen", ["generate", "--quiet"], options)
    say("Building...")
    const project = ["-project", "AlteredShell.xcodeproj", "-scheme", "AlteredShell"]
    const target = ["-configuration", "Debug", "-destination", "platform=macOS,arch=arm64"]
    execFileSync(
        "xcodebuild",
        ["build", "-quiet", ...project, ...target, "-derivedDataPath", DERIVED],
        options
    )
}

/** Quits the running app, replaces the installed copy with the new build, and starts it, on `url` if given. */
export function restart(url) {
    quit()
    install()
    start(url)
    say(`Running ${APP}`)
}

/** Replaces only this app: anything else under its name stops the install. */
function install() {
    if (existsSync(APP)) {
        const plist = resolve(APP, "Contents/Info.plist")
        const id = execFileSync("plutil", ["-extract", "CFBundleIdentifier", "raw", plist], {
            encoding: "utf8"
        }).trim()
        if (id !== BUNDLE_ID) fail(`${APP} is a different app (${id}). Move it, then run again.`)
        rmSync(APP, { recursive: true })
    }
    execFileSync("ditto", [BUILT, APP], { stdio: "inherit" })
}

/** Launch Services refuses (-600) for a moment after the old process is gone, so this retries. */
function start(url) {
    const args = url ? ["--env", `ALTERED_SHELL_URL=${url}`, APP] : [APP]
    for (let tries = 1; ; tries++) {
        try {
            execFileSync("open", args, { stdio: "pipe", encoding: "utf8" })
            return
        } catch (error) {
            if (tries === 20) fail(`The app did not start: ${error.stderr || error.message}`)
            sleep(250)
        }
    }
}

function sleep(milliseconds) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

/**
 * Quits every running copy of the shell, so two never compete for the hotkey. The second name is
 * the process before the rename (ALTERED.app).
 */
function quit() {
    const pattern = "/Contents/MacOS/AlteredShell$|/Debug/ALTERED.app/Contents/MacOS/ALTERED$"
    const running = () => {
        try {
            return execFileSync("pgrep", ["-f", pattern], { encoding: "utf8" }).trim().split("\n")
        } catch (error) {
            if (error.status === 1) return []
            throw error
        }
    }
    for (const pid of running()) process.kill(Number(pid), "SIGTERM")
    for (let tries = 0; running().length > 0; tries++) {
        if (tries === 50) fail("The running app did not quit. Quit it and run this again.")
        sleep(100)
    }
}
