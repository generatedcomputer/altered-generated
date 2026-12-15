import { access, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { type Conversation, listConversations, readConversation } from "./elevenlabs.ts"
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

export const fileName = (conversation: Conversation, timeZone: string): string =>
    `${localStamp(conversation.startedAt, timeZone).replace(" ", "-").replace(":", "")}-${conversation.id.slice(-6)}.md`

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

const exists = (path: string): Promise<boolean> =>
    access(path).then(
        () => true,
        () => false
    )

/** Saves every real call not saved yet and returns the new files. Safe to run any time. */
export const syncTranscripts = async (
    agentId: string,
    folder: string,
    config: Pick<WakeConfig, "timeZone">
): Promise<string[]> => {
    await mkdir(folder, { recursive: true })
    const saved: string[] = []
    for (const listed of await listConversations(agentId)) {
        //  Still running, or never answered.
        if (listed.status !== "done") continue
        const path = join(folder, fileName(listed, config.timeZone))
        if (await exists(path)) continue
        const conversation = await readConversation(listed.id)
        //  Rehearsals have no phone, and a call he never spoke on says nothing.
        if (!conversation.phone || !conversation.lines.some(line => line.role === "user")) continue
        await writeFile(path, `${toMarkdown(conversation, config.timeZone)}\n`)
        saved.push(path)
    }
    return saved.sort()
}
