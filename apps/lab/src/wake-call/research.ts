import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { isStepCount, ToolLoopAgent, tool } from "ai"
import { parseTarGzip } from "nanotar"
import { z } from "zod"
import { requireEnv } from "../env.ts"
import { log } from "../log.ts"
import { currentCommit, githubFetch } from "./knowledge.ts"
import { unsavedCalls } from "./memory.ts"
import type { WakeConfig } from "./store.ts"

/**
 * Answers one question from the private knowledge base while the call carries on. A separate agent
 * with its own context does the reading, and only its short answer reaches the conversation.
 */
export type KnowledgeFile = { path: string; text: string }

let corpus: { sha: string; files: KnowledgeFile[] } | undefined

/** Every Markdown file of the current commit, kept in memory while the server instance lives. */
const loadCorpus = async (): Promise<KnowledgeFile[]> => {
    const sha = await currentCommit()
    if (corpus?.sha === sha) return corpus.files
    const response = await githubFetch(`tarball/${sha}`, "application/vnd.github+json")
    const entries = await parseTarGzip(await response.arrayBuffer())
    const files = entries
        .filter(entry => entry.name.endsWith(".md") && entry.data !== undefined)
        .map(entry => ({
            //  The archive wraps everything in one folder named after the commit.
            path: entry.name.slice(entry.name.indexOf("/") + 1),
            text: entry.text
        }))
    if (files.length === 0) throw new Error("The knowledge base archive held no Markdown")
    corpus = { sha, files }
    return files
}

const RESULT_BUDGET = 12_000
const PASSAGE_LIMIT = 2_500

/** Paragraphs matching the most terms first, each with the place it came from. */
export const searchFiles = (files: readonly KnowledgeFile[], terms: readonly string[]): string => {
    const wanted = terms.map(term => term.toLowerCase().trim()).filter(Boolean)
    const hits: { score: number; where: string; text: string }[] = []
    for (const { path, text } of files) {
        let line = 1
        for (const paragraph of text.split(/\n[ \t]*\n/)) {
            const lower = paragraph.toLowerCase()
            const score = wanted.filter(term => lower.includes(term)).length
            if (score > 0) {
                const first = Math.min(
                    ...wanted.map(term => lower.indexOf(term)).filter(index => index >= 0)
                )
                const from = Math.max(0, first - PASSAGE_LIMIT / 2)
                const cut = paragraph.length > PASSAGE_LIMIT
                hits.push({
                    score,
                    where: `${path}:${line}${cut ? " (excerpt of a longer passage)" : ""}`,
                    text: cut ? paragraph.slice(from, from + PASSAGE_LIMIT) : paragraph.trim()
                })
            }
            line += paragraph.split("\n").length + 1
        }
    }
    hits.sort((a, b) => b.score - a.score)
    const shown: string[] = []
    let used = 0
    for (const hit of hits) {
        if (used + hit.text.length > RESULT_BUDGET) break
        used += hit.text.length
        shown.push(`[${hit.where}]\n${hit.text}`)
    }
    if (shown.length === 0) return "No matches. Try other words."
    return `${shown.join("\n\n")}\n\n(${shown.length} of ${hits.length} matching passages shown, best first)`
}

const MAX_STEPS = 6
const RESEARCH_TIMEOUT_MS = 60_000

export const research = async (config: WakeConfig, question: string): Promise<string> => {
    const startedAt = Date.now()
    const [saved, recent] = await Promise.all([loadCorpus(), unsavedCalls(config.timeZone)])
    const files = [...saved, ...recent]
    const loadMs = Date.now() - startedAt
    const agent = new ToolLoopAgent({
        model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
            config.researchModel,
            { reasoning: { effort: "low" } }
        ),
        instructions: `You search one man's private knowledge base (his decisions, letters, and archived conversations about building ALTERED) to answer a question he just asked on a live phone call. "He" and "his" mean the person asking.

Be quick: two or three rounds at most, several searches at once with different wording, then answer. Files under sources/chats hold his own words; files under sources/calls are past phone calls, where only the lines marked Him are his and the caller's lines prove nothing; decisions.md holds what was settled; newer dates win.

Answer in under 180 words of plain notes for someone who will say them aloud: the direct answer first, then the few specifics that make it land (what happened, and when). Use everyday words, the way you would tell a friend, and explain anything technical by what it does. Quote him only if he asked for quotes, and then word for word. Use only what you found. If the files do not answer it, say so and give the closest thing you did find. No markdown, file names, or decision numbers.

Files:
${files.map(file => file.path).join("\n")}`,
        tools: {
            search: tool({
                description: "Find passages containing any of these words or phrases.",
                inputSchema: z.object({
                    terms: z
                        .array(z.string())
                        .min(1)
                        .describe("Words or short phrases to look for.")
                }),
                execute: async ({ terms }) => searchFiles(files, terms)
            }),
            read: tool({
                description: "Read part of a file around a line you found.",
                inputSchema: z.object({
                    path: z.string(),
                    line: z.number().int().min(1),
                    lines: z.number().int().min(1).max(150)
                }),
                execute: async ({ path, line, lines }) => {
                    const file = files.find(candidate => candidate.path === path)
                    if (file === undefined) return `No file ${path}.`
                    return file.text
                        .split("\n")
                        .slice(line - 1, line - 1 + lines)
                        .join("\n")
                }
            })
        },
        stopWhen: isStepCount(MAX_STEPS),
        //  The last step has to be the answer, not another search.
        prepareStep: ({ stepNumber }) =>
            stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" } : {}
    })
    const result = await agent.generate({
        prompt: question,
        abortSignal: AbortSignal.timeout(RESEARCH_TIMEOUT_MS)
    })
    const answer = result.text.trim()
    if (answer === "") throw new Error("The research came back empty")
    log("wake-call.research", {
        loadMs,
        ms: Date.now() - startedAt,
        steps: result.steps.length,
        tokensIn: result.totalUsage.inputTokens ?? null
    })
    return answer
}
