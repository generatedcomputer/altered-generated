import { mkdir, readdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { type Conversation, listConversations, readConversation } from "./elevenlabs.ts"
import { markSaved } from "./memory.ts"
import type { WakeConfig } from "./store.ts"

/**
 * Copies of real phone calls for the private knowledge base. Only an agent or a person running the
 * CLI writes them; the voice agent itself never can. Calls are kept word for word and labelled, so
 * nobody later takes the caller's lines, or a misheard word, for his decision.
 */

const pad = (value: number) => String(value).padStart(2, "0")

const clock = (seconds: number): string =>
    `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`

/** `2026-12-14 23:13` in his zone. */
const localStamp = (seconds: number, timeZone: string): string =>
    new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone }).format(
        new Date(seconds * 1000)
    )

const ID_LENGTH = 6

export const fileName = (conversation: Conversation, timeZone: string): string =>
    `${localStamp(conversation.startedAt, timeZone).replace(" ", "-").replace(":", "")}-${conversation.id.slice(-ID_LENGTH)}.md`

export const toMarkdown = (conversation: Conversation, timeZone: string): string => {
    const { id, startedAt, seconds, inbound, mode, lines } = conversation
    return [
        `# Phone call, ${localStamp(startedAt, timeZone)} (${timeZone})`,
        [
            `- ${inbound ? "He rang" : "We rang him"}${mode === null ? "" : `, ${mode} mode`}, ${clock(seconds)} long. ElevenLabs id \`${id}\`.`,
            "- His lines are speech-to-text, so words can be misheard. The caller's lines come from a fast, cheaper model: its claims are not facts or decisions."
        ].join("\n"),
        ...lines.map(
            line =>
                `**${line.role === "user" ? "Him" : "Caller"} (${clock(line.at)}):** ${line.content}`
        )
    ].join("\n\n")
}

/** The calls a folder already holds, by the end of their id, whatever hour their name shows. */
export const savedIds = (names: readonly string[]): Set<string> =>
    new Set(
        names
            .filter(name => name.endsWith(".md"))
            .map(name => name.slice(-(ID_LENGTH + ".md".length), -".md".length))
    )

/** Shorter than this is a carrier's voicemail line or a hang-up, not a conversation. */
const MIN_SECONDS = 15

/** Saves every real call not saved yet and returns the new files. Safe to run any time. */
export const syncTranscripts = async (
    agentId: string,
    folder: string,
    config: Pick<WakeConfig, "timeZone">
): Promise<string[]> => {
    await mkdir(folder, { recursive: true })
    //  By id, not by name: a machine with older time zone data names the same call an hour off.
    const already = savedIds(await readdir(folder))
    const saved: string[] = []
    for (const listed of await listConversations(agentId)) {
        if (listed.status !== "done" || listed.seconds < MIN_SECONDS) continue
        if (already.has(listed.id.slice(-ID_LENGTH))) continue
        const path = join(folder, fileName(listed, config.timeZone))
        const conversation = await readConversation(listed.id)
        //  Rehearsals have no phone, and a call he never spoke on says nothing.
        if (!conversation.phone || !conversation.lines.some(line => line.role === "user")) continue
        await writeFile(path, `${toMarkdown(conversation, config.timeZone)}\n`)
        if (conversation.session !== null) await markSaved(conversation.session)
        saved.push(path)
    }
    return saved.sort()
}
