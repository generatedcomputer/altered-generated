import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { publicUrl, requireEnv } from "./env.ts"
import { describeError } from "./log.ts"
import {
    agentId,
    cancel,
    endedPath,
    listScheduled,
    placeCall,
    resumeCall,
    scheduleDaily,
    scheduleOnce
} from "./wake-call/calls.ts"
import {
    assertCallVoice,
    createAgent,
    createSecret,
    listVoices,
    updateAgent
} from "./wake-call/elevenlabs.ts"
import { loadKnowledge } from "./wake-call/knowledge.ts"
import { letterToken, letterUrl, textLetterLink } from "./wake-call/letter.ts"
import { catchUp, describeMemories, recall } from "./wake-call/memory.ts"
import { research } from "./wake-call/research.ts"
import { type CallRequest, clearChain, stopRedials } from "./wake-call/session.ts"
import {
    AGENT_KEYS,
    configSchema,
    DEFAULT_CONFIG,
    hasConfig,
    listWakes,
    readConfig,
    readResources,
    type WakeConfig,
    writeConfig,
    writeResources
} from "./wake-call/store.ts"
import { dailyCronUtc, formatLocal, parseWhen } from "./wake-call/time.ts"
import { syncTranscripts } from "./wake-call/transcripts.ts"
import { routeIncomingCalls } from "./wake-call/twilio.ts"

const USAGE = `pnpm lab <command>

  config show                 print the wake-call config (context shown by length only)
  config init                 write the default config (refuses to overwrite)
  config set <key> <value>    change one key; agent keys are synced to ElevenLabs
  config reset <key>          put one key back to its default
  config context <file>       upload private context from a local file

  voices                      list the ElevenLabs voices on the account
  agent sync                  create or update the ElevenLabs agent (and its LLM secret)
  phone answer                have Koa answer the number when you ring it

  call now [note]             ring now; the note steers this one call
  call resume [opening line]  carry on the last conversation where it stopped
  call at <when>              ring once: 2026-12-14T04:00 (local), ISO with offset, or "in 2h"
  call daily <HH:mm>          ring every day at a local time
  call stop                   stop ringing again for calls already made
  call list                   show what is scheduled
  call cancel <id>            cancel a one-off or a daily call
  (call now, at, and daily take --koa for the open assistant, --once for no ringing
   again, --redial to ring again in koa mode)

  letter link | text          print, or text him, a fresh link to his letter
  memory                      what the next call remembers of the last ones
  transcripts [folder]        save new phone calls to the knowledge base checkout
  ask <question>              search the knowledge base the way a call does
  knowledge                   refresh and print what the caller knows about the work
  log                         recent wake confirmations`

/** The private knowledge base, checked out beside this repository. */
const KNOWLEDGE_CALLS = fileURLToPath(
    new URL("../../../../altered-knowledge-base/sources/calls", import.meta.url)
)

const llmUrl = (): string => `${publicUrl()}/wake-call/llm`

const syncAgent = async (config: WakeConfig): Promise<string> => {
    const resources = await readResources()
    let secretId = resources.secretId
    if (secretId === undefined) {
        secretId = (await createSecret("lab-wake-call-llm", requireEnv("LAB_LLM_SECRET"))).secret_id
        await writeResources({ ...resources, secretId })
    }
    if (resources.agentId !== undefined) {
        await updateAgent(resources.agentId, config, llmUrl(), secretId)
        return `Updated agent ${resources.agentId} (LLM at ${llmUrl()}).`
    }
    const { agent_id: agentId } = await createAgent(config, llmUrl(), secretId)
    await writeResources({ ...(await readResources()), agentId })
    return `Created agent ${agentId} (LLM at ${llmUrl()}).`
}

/** Splits off `--koa`, `--once` and `--redial`; what is left is a note, or a time. */
const readRequest = (
    note: string[],
    reason: string,
    words: string[] = note
): { request: CallRequest; rest: string[] } => {
    const rest = words.filter(word => !word.startsWith("--"))
    const unknown = words.filter(
        word => word.startsWith("--") && !["--koa", "--once", "--redial"].includes(word)
    )
    if (unknown.length > 0) throw new Error(`Unknown option ${unknown.join(", ")}`)
    const text = note.filter(word => !word.startsWith("--")).join(" ")
    return {
        rest,
        request: {
            reason: text || reason,
            mode: words.includes("--koa") ? "koa" : "morning",
            attempt: 1,
            ...(words.includes("--once") ? { redial: false } : {}),
            ...(words.includes("--redial") ? { redial: true } : {})
        }
    }
}

const setKey = async (
    key: string | undefined,
    value: string | number | undefined,
    usage: string
): Promise<string> => {
    const keys = Object.keys(configSchema.shape).filter(name => name !== "context")
    if (key === undefined || !keys.includes(key))
        throw new Error(`Usage: ${usage}. Keys: ${keys.join(", ")}`)
    const config = configSchema.parse({ ...(await readConfig()), [key]: value })
    if (key === "voiceId" || key === "koaVoiceId") await assertCallVoice(String(value))
    //  The agent first: if ElevenLabs refuses the change, nothing is saved.
    const synced =
        (AGENT_KEYS as readonly string[]).includes(key) &&
        (await readResources()).agentId !== undefined
            ? ` ${await syncAgent(config)}`
            : ""
    await writeConfig(config)
    return `Set ${key}.${synced}`
}

const commands: Record<string, (args: string[]) => Promise<string>> = {
    "config show": async () => {
        const { context, ...rest } = await readConfig()
        return JSON.stringify({ ...rest, context: `${context.length} characters` }, null, 2)
    },
    "config init": async () => {
        if (await hasConfig())
            return "A config already exists. Use: pnpm lab config set <key> <value>"
        await writeConfig(DEFAULT_CONFIG)
        return "Wrote the default config."
    },
    "config set": async ([key, ...words]) =>
        setKey(key, words.join(" "), "config set <key> <value>"),
    "config reset": async ([key]) =>
        setKey(key, DEFAULT_CONFIG[key as keyof WakeConfig], "config reset <key>"),
    "config context": async ([file]) => {
        if (file === undefined) throw new Error("Usage: config context <file>")
        const context = await readFile(file, "utf8")
        await writeConfig({ ...(await readConfig()), context })
        return `Uploaded ${context.length} characters of context.`
    },
    voices: async () => {
        const { voices } = await listVoices()
        return voices
            .map(voice => {
                const labels = Object.values(voice.labels ?? {}).join(", ")
                return `${voice.voice_id}  ${voice.name} [${voice.category ?? "?"}] ${labels}\n    ${voice.preview_url ?? ""}`
            })
            .join("\n")
    },
    "agent sync": async () => syncAgent(await readConfig()),
    "phone answer": async () => {
        await routeIncomingCalls(
            requireEnv("TWILIO_PHONE_NUMBER"),
            `${publicUrl()}/wake-call/incoming`,
            `${publicUrl()}${endedPath}`
        )
        return "Ring the number from your phone and Koa answers."
    },
    "call now": async words => {
        const callSid = await placeCall(readRequest(words, "he asked for a call right now").request)
        return callSid === null
            ? "Not placed: a morning call is already ringing him. Run `call stop` first to replace it."
            : `Ringing. Twilio call ${callSid}.`
    },
    "call resume": async words => {
        const opener =
            words.join(" ") || "Hey, sorry, we got cut off. I've still got everything. Keep going."
        return `Ringing. Twilio call ${await resumeCall(opener)}.`
    },
    "call at": async words => {
        const { timeZone } = await readConfig()
        const now = new Date()
        const { request, rest } = readRequest([], "he scheduled this one himself", words)
        const at = parseWhen(rest.join(" "), now, timeZone)
        if (at.getTime() <= now.getTime())
            throw new Error(`${formatLocal(at, timeZone)} is in the past.`)
        const id = await scheduleOnce(at, request)
        return `Scheduled ${formatLocal(at, timeZone)}. Id ${id}`
    },
    "call daily": async words => {
        const { request, rest } = readRequest([], "his daily call", words)
        const [time] = rest
        const { timeZone } = await readConfig()
        const cron = dailyCronUtc(time ?? "", new Date(), timeZone)
        const id = await scheduleDaily(cron, request)
        return `Daily at ${time} ${timeZone} (cron "${cron}" UTC). Id ${id}`
    },
    "call list": async () => {
        const { timeZone } = await readConfig()
        const { pending, daily } = await listScheduled()
        const lines = [
            ...pending.map(
                call =>
                    `once   ${call.messageId}  ${formatLocal(new Date(call.at), timeZone)}  (${call.reason})`
            ),
            ...daily.map(
                schedule =>
                    `daily  ${schedule.scheduleId}  cron "${schedule.cron}" UTC${schedule.isPaused ? " (paused)" : ""}`
            )
        ]
        return lines.length === 0 ? "Nothing scheduled." : lines.join("\n")
    },
    "call stop": async () => {
        await Promise.all([stopRedials(), clearChain()])
        return "It will not ring again for any call made so far. Scheduled calls are unchanged."
    },
    "call cancel": async ([id]) => {
        if (id === undefined) throw new Error("Usage: call cancel <id>")
        return `Cancelled the ${await cancel(id)} call ${id}.`
    },
    "letter link": async () => letterUrl(letterToken(new Date())),
    "letter text": async () =>
        (await textLetterLink(new Date())) ? "Texted." : "The text failed. See the log line above.",
    memory: async () => {
        const config = await readConfig()
        await catchUp(config)
        return describeMemories(await recall(), config.timeZone) || "Nothing to carry over."
    },
    transcripts: async ([folder = KNOWLEDGE_CALLS]) => {
        const saved = await syncTranscripts(await agentId(), folder, await readConfig())
        return saved.length === 0 ? "No new calls." : `Saved:\n${saved.join("\n")}`
    },
    knowledge: async () => {
        const text = await loadKnowledge(await readConfig())
        return text === "" ? "No digest: the knowledge base could not be read." : text
    },
    ask: async words => {
        if (words.length === 0) throw new Error("Usage: ask <question>")
        return research(await readConfig(), words.join(" "))
    },
    log: async () => {
        const { timeZone } = await readConfig()
        const wakes = await listWakes(14)
        return wakes.length === 0
            ? "No confirmations yet."
            : wakes
                  .map(wake => `${formatLocal(new Date(wake.at), timeZone)}  ${wake.plan}`)
                  .join("\n")
    }
}

const [first = "", second = "", ...rest] = process.argv.slice(2)
const pair = commands[`${first} ${second}`]
const single = commands[first]
const run =
    pair !== undefined
        ? () => pair(rest)
        : single !== undefined
          ? () => single([second, ...rest].filter(Boolean))
          : undefined

if (run === undefined) {
    process.stdout.write(`${USAGE}\n`)
    process.exitCode = first === "" || first === "help" ? 0 : 1
} else {
    try {
        process.stdout.write(`${await run()}\n`)
    } catch (error) {
        process.stderr.write(`${describeError(error)}\n`)
        process.exitCode = 1
    }
}
