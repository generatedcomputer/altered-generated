//  Controls the Mac menu bar strip, standing in for the web app or a server: it keeps the whole
//  state in apps/shell/.menubar.json and sends all of it to the app through the debug URL.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { APP, build, fail, restart, say } from "./app.mjs"

const SHELL = resolve(import.meta.dirname, "..")
const FILE = resolve(SHELL, ".menubar.json")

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

  run                  build and install the Mac app, (re)start it, show the strip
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

const [command, value] = process.argv.slice(2)
const state = load()
const withMode = mode => ({ ...state, mode, text: value ?? state.text })

switch (command) {
    case "run":
        build()
        restart()
        send({ ...state, enabled: true })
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
