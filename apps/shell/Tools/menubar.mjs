//  Controls the Mac menu bar strip, standing in for the web app or a server: it keeps the whole
//  state in apps/shell/.menubar.json and sends all of it to the app through the debug URL.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const SHELL = resolve(import.meta.dirname, "..")
const FILE = resolve(SHELL, ".menubar.json")
const APP = resolve(SHELL, "build/DerivedData/Build/Products/Debug/ALTERED.app")

const DEFAULTS = {
    enabled: true,
    maxChars: 24,
    mode: "static",
    text: "ALTERED",
    motion: "smooth",
    speed: 1,
    pause: 3,
    separator: "   "
}

const USAGE = `pnpm menubar <command>

  run                  build the Mac app, (re)start it, show the strip
  on | off             show or hide the strip
  set <text>           change the text, keep the mode
  static [text]        hold still; text over the width ends in …
  marquee [text]       scroll
  motion [smooth|step] how the marquee moves; no value toggles
  speed <0.1-20>       multiplier; 1 is 4 characters a second
  pause <seconds>      rest before each pass; 0 or off never stops
  separator <text>     between the end and the next copy, such as " • "
  width <1-64>         most characters shown
  status               the saved settings
  apply                send .menubar.json again, after editing it by hand
  reset                back to the defaults`

const say = line => process.stdout.write(`${line}\n`)

function fail(message) {
    process.stderr.write(`${message}\n`)
    process.exit(1)
}

function number(name, raw, min, max) {
    const value = typeof raw === "string" && raw.trim() === "" ? Number.NaN : Number(raw)
    if (!(value >= min && value <= max)) fail(`${name} must be a number from ${min} to ${max}.`)
    return value
}

function text(name, raw, limit) {
    if (typeof raw !== "string") fail(`${name} needs a value in quotes.`)
    if (/\p{Cc}/u.test(raw)) fail(`${name} must be one line with no control characters.`)
    if (length(raw) > limit || Buffer.byteLength(raw) > limit * 8)
        fail(`${name} must be at most ${limit} characters.`)
    return raw
}

function length(value) {
    return [...new Intl.Segmenter().segment(value)].length
}

function oneOf(name, raw, options) {
    if (!options.includes(raw)) fail(`${name} must be ${options.join(" or ")}.`)
    return raw
}

/** The same checks the app makes, so a hand-edited file fails here with a reason. */
function check(state) {
    if (typeof state.enabled !== "boolean") fail("enabled must be true or false.")
    number("width", state.maxChars, 1, 64)
    if (!Number.isInteger(state.maxChars)) fail("width must be a whole number.")
    oneOf("mode", state.mode, ["static", "marquee"])
    oneOf("motion", state.motion, ["smooth", "step"])
    number("speed", state.speed, 0.1, 20)
    number("pause", state.pause, 0, 3600)
    text("text", state.text, 500)
    text("separator", state.separator, 64)
    return state
}

function load() {
    if (!existsSync(FILE)) return { ...DEFAULTS }
    try {
        return { ...DEFAULTS, ...JSON.parse(readFileSync(FILE, "utf8")) }
    } catch (error) {
        return fail(`${FILE} could not be read: ${error.message}. Fix it or delete it.`)
    }
}

/** The document the app takes: a union on `content.type`. */
function wire({ enabled, maxChars, mode, text, motion, speed, pause, separator }) {
    const content =
        mode === "static"
            ? { type: "static", text }
            : { type: "marquee", text, motion, speed, pause, separator }
    return { enabled, maxChars, content }
}

function send(state) {
    check(state)
    const count = length(state.text)
    if (state.mode === "static" && count > state.maxChars)
        say(
            `Warning: ${count} characters, ${state.maxChars} fit, so it will end in "…". To show it all: pnpm menubar marquee`
        )
    if (!existsSync(APP)) fail("The app is not built yet. Run: pnpm menubar run")
    writeFileSync(FILE, `${JSON.stringify(state, null, 4)}\n`)
    const url = `altered-debug://menubar?state=${encodeURIComponent(JSON.stringify(wire(state)))}`
    //  In the background, to this build by path: another copy of the app never takes the command.
    execFileSync("open", ["-g", "-a", APP, url], { stdio: "inherit" })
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

function run(state) {
    const env = { ...process.env, ALTERED_TEAM: team() }
    const options = { cwd: SHELL, env, stdio: "inherit" }
    execFileSync("xcodegen", ["generate", "--quiet"], options)
    say("Building...")
    const project = ["-project", "AlteredShell.xcodeproj", "-scheme", "AlteredShell"]
    const target = ["-configuration", "Debug", "-destination", "platform=macOS,arch=arm64"]
    execFileSync(
        "xcodebuild",
        ["build", "-quiet", ...project, ...target, "-derivedDataPath", "build/DerivedData"],
        options
    )
    quit()
    //  Started normally first: an app started by the URL alone shows the strip but no window.
    start()
    send({ ...state, enabled: true })
}

/** Launch Services refuses (-600) for a moment after the old process is gone, so this retries. */
function start() {
    for (let tries = 1; ; tries++) {
        try {
            execFileSync("open", ["-g", APP], { stdio: "pipe", encoding: "utf8" })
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

/** Quits this build if it is running, so the new one starts. */
function quit() {
    const pattern = `${APP}/Contents/MacOS/ALTERED`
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

const [command, value] = process.argv.slice(2)
const state = load()
const withMode = mode => ({ ...state, mode, text: value ?? state.text })

switch (command) {
    case "run":
        run(state)
        break
    case "on":
    case "off":
        send({ ...state, enabled: command === "on" })
        break
    case "set":
        send({ ...state, text: value })
        break
    case "static":
    case "marquee":
        send(withMode(command))
        break
    case "motion":
        send({ ...state, motion: value ?? (state.motion === "smooth" ? "step" : "smooth") })
        break
    case "speed":
        send({ ...state, speed: number("speed", value, 0.1, 20) })
        break
    case "pause":
        send({ ...state, pause: value === "off" ? 0 : number("pause", value, 0, 3600) })
        break
    case "separator":
        send({ ...state, separator: value })
        break
    case "width":
        send({ ...state, maxChars: number("width", value, 1, 64) })
        break
    case "status":
        say(JSON.stringify(state, null, 4))
        break
    case "apply":
        send(state)
        break
    case "reset":
        send({ ...DEFAULTS })
        break
    default:
        say(USAGE)
        if (command !== undefined && command !== "help") process.exit(1)
}
