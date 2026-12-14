import { Hono } from "hono"
import { wakeCall } from "./wake-call/routes.ts"

/**
 * The lab server: a place to prototype features end to end. Each feature mounts its own routes.
 * Vercel picks this default export up as a Hono app; `serve.ts` runs it locally.
 */
const app = new Hono()

app.get("/", c => c.text("lab ok"))
app.route("/wake-call", wakeCall)

export default app
