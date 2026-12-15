import { timingSafeEqual } from "node:crypto"
import { Receiver } from "@upstash/qstash"
import { Hono } from "hono"
import { z } from "zod"
import { publicUrl, requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { createWakeAgent } from "./agent.ts"
import { dialPath, placeCall } from "./calls.ts"
import { chatRequestSchema, toChatCompletionStream, toModelMessages } from "./openai-compat.ts"
import {
    claimDelivery,
    listBriefs,
    listWakes,
    readConfig,
    releaseDelivery,
    removePending
} from "./store.ts"

export const wakeCall = new Hono()

const dialBodySchema = z.object({ reason: z.string() })

/** Constant-time bearer check. Fails closed when the secret is missing or empty. */
const hasLlmSecret = (header: string | undefined): boolean => {
    const expected = Buffer.from(`Bearer ${requireEnv("LAB_LLM_SECRET")}`)
    const given = Buffer.from(header ?? "")
    return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * The custom LLM endpoint. ElevenLabs posts the conversation here on every turn and speaks what
 * streams back. Every path suffix an OpenAI-style client might append is accepted.
 */
wakeCall.on("POST", ["/llm", "/llm/chat/completions", "/llm/v1/chat/completions"], async c => {
    if (!hasLlmSecret(c.req.header("authorization"))) {
        log("wake-call.llm-unauthorized")
        return c.json({ error: "unauthorized" }, 401)
    }

    const parsed = chatRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) {
        log("wake-call.llm-bad-request", { issues: parsed.error.issues.length })
        return c.json({ error: "expected a chat completions request" }, 400)
    }

    const startedAt = Date.now()
    const [config, [brief], [wake]] = await Promise.all([readConfig(), listBriefs(1), listWakes(1)])
    //  A plan recorded after this call was prepared belongs to this call.
    const recordedPlan =
        brief !== undefined && wake !== undefined && wake.at > brief.at ? wake.plan : undefined
    const configMs = Date.now() - startedAt
    const messages = toModelMessages(parsed.data.messages)
    log("wake-call.turn", { messages: messages.length, model: config.llmModel, configMs })

    const result = await createWakeAgent(config, new Date(), brief, recordedPlan).stream({
        messages,
        abortSignal: c.req.raw.signal
    })

    return new Response(
        toChatCompletionStream(result.stream, {
            model: config.llmModel,
            forwardedTools: ["end_call"],
            startedAt
        }),
        { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } }
    )
})

const readReason = (body: string): string => {
    const parsed = dialBodySchema.safeParse(JSON.parse(body === "" ? "{}" : body))
    return parsed.success ? parsed.data.reason : "scheduled"
}

let receiver: Receiver | undefined

/**
 * QStash fires this at the scheduled time. The signature is verified against the exact published
 * URL; replays and retried deliveries never ring twice.
 */
wakeCall.post("/dial", async c => {
    receiver ??= new Receiver({
        currentSigningKey: requireEnv("QSTASH_CURRENT_SIGNING_KEY"),
        nextSigningKey: requireEnv("QSTASH_NEXT_SIGNING_KEY")
    })
    const signature = c.req.header("upstash-signature")
    const messageId = c.req.header("upstash-message-id")
    const body = await c.req.text()

    if (signature === undefined || messageId === undefined)
        return c.json({ error: "unsigned" }, 401)
    const valid = await receiver
        .verify({ signature, body, url: `${publicUrl()}${dialPath}` })
        .catch((error: unknown) => {
            log("wake-call.dial-signature-invalid", { error: describeError(error) })
            return false
        })
    if (!valid) return c.json({ error: "invalid signature" }, 401)

    if (!(await claimDelivery(signature, messageId))) {
        log("wake-call.dial-duplicate", { messageId })
        return c.json({ ok: true, duplicate: true })
    }

    try {
        const { conversationId } = await placeCall(readReason(body))
        await removePending(messageId)
        return c.json({ ok: true, conversationId })
    } catch (error) {
        //  Let QStash's retry through: the delivery is released and the call stays pending.
        await releaseDelivery(messageId)
        log("wake-call.dial-failed", { messageId, error: describeError(error) })
        return c.json({ error: "dial failed" }, 500)
    }
})
