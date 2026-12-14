import { serve } from "@hono/node-server"
import { requireEnv } from "./env.ts"
import app from "./index.ts"
import { log } from "./log.ts"

const port = Number(requireEnv("LAB_PORT"))

serve({ fetch: app.fetch, port }, info => log("lab.listening", { port: info.port }))
