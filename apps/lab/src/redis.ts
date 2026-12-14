import { Redis } from "@upstash/redis"
import { requireEnv } from "./env.ts"

let client: Redis | undefined

/** The lab's only store. Keys are namespaced by feature, for example `lab:wake-call:*`. */
export const redis = (): Redis => {
    client ??= new Redis({
        url: requireEnv("UPSTASH_REDIS_REST_URL"),
        token: requireEnv("UPSTASH_REDIS_REST_TOKEN")
    })
    return client
}
