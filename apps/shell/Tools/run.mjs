//  `pnpm shell`: build and install the Mac app, serve the editor from this repository, and open the
//  app on it. The server runs until Ctrl-C, and the page updates as files are saved.
import { spawn } from "node:child_process"
import { resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { build, fail, restart, say } from "./app.mjs"

const PORT = 5173
const URL = `http://localhost:${PORT}/markdown`
const EDITOR = resolve(import.meta.dirname, "../../thought-editor")

/** Whether this editor answers; another program on the port is an error, never opened by mistake. */
async function isServing() {
    let response
    try {
        response = await fetch(URL)
    } catch {
        return false
    }
    if (!(await response.text()).includes("<title>ALTERED Markdown</title>"))
        fail(`Port ${PORT} is used by something else. Stop it, then run again.`)
    return true
}

async function serve() {
    if (await isServing()) return say(`Using the editor already running at ${URL}`)
    const args = ["exec", "vite", "--port", String(PORT), "--strictPort"]
    const server = spawn("pnpm", args, { cwd: EDITOR, stdio: "inherit" })
    server.on("error", error => fail(`The editor did not start: ${error.message}`))
    server.on("exit", code => process.exit(code ?? 0))
    for (let tries = 0; !(await isServing()); tries++) {
        if (tries === 100) {
            server.kill()
            fail("The editor did not answer within 10 seconds.")
        }
        await sleep(100)
    }
}

build()
await serve()
restart(URL)
