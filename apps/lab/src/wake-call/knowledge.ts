import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import { generateText } from "ai"
import { requireEnv } from "../env.ts"
import { describeError, log } from "../log.ts"
import { readDigest, type WakeConfig, writeDigest } from "./store.ts"
import { formatLocal } from "./time.ts"

/**
 * What he is working on right now, read from his private knowledge base before a call is dialed.
 * Read only: the token needs nothing beyond Contents read on this one repository.
 */
const REPOSITORY = "generatedcomputer/altered-knowledge-base"
const GITHUB_TIMEOUT_MS = 10_000
const DIGEST_TIMEOUT_MS = 60_000
const RECENT_DECISIONS = 12

export const githubFetch = async (
    path: string,
    accept: string,
    options: { timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<Response> => {
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
        headers: {
            authorization: `Bearer ${requireEnv("KB_GITHUB_TOKEN")}`,
            accept,
            "user-agent": "lab-server",
            "x-github-api-version": "2022-11-28",
            ...options.headers
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? GITHUB_TIMEOUT_MS)
    })
    if (!response.ok) throw new Error(`GitHub ${path} failed with ${response.status}`)
    return response
}

const github = async (path: string, accept: string): Promise<string> =>
    (await githubFetch(path, accept)).text()

export const currentCommit = async (): Promise<string> =>
    (await github("commits/main", "application/vnd.github.sha")).trim()

const readFileAt = (path: string, sha: string): Promise<string> =>
    github(`contents/${path}?ref=${sha}`, "application/vnd.github.raw+json")

/** The newest decisions, whole. Older ones are already reflected in state.md. */
export const recentDecisions = (markdown: string, count: number): string =>
    markdown
        .split(/^(?=### D\d+)/m)
        .slice(1)
        .slice(-count)
        .join("")

const summarize = async (config: WakeConfig, sha: string): Promise<string> => {
    const [state, decisions, todos] = await Promise.all(
        ["state.md", "decisions.md", "todos.md"].map(path => readFileAt(path, sha))
    )
    const { text } = await generateText({
        model: createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") }).chat(
            config.researchModel
        ),
        abortSignal: AbortSignal.timeout(DIGEST_TIMEOUT_MS),
        system: `You brief the caller of a personal wake-up call on where his work stands. Write under 250 words of plain spoken-style notes, no markdown:
- what he is building right now, and why it matters to the current goal,
- what he finished most recently,
- the two or three most concrete next steps he could start this morning, by name,
- anything blocked or waiting on him.
Prefer his own hand-written product work over side prototypes, and leave out this wake-up call and its tooling. Dates matter: newer entries win over older ones. Use only what the files say, never invent, and leave out decision numbers, file paths, credentials, phone numbers, and account ids.`,
        prompt: `It is ${formatLocal(new Date(), config.timeZone)}.\n\n<state>\n${state}\n</state>\n\n<recent_decisions>\n${recentDecisions(decisions ?? "", RECENT_DECISIONS)}\n</recent_decisions>\n\n<todos>\n${todos}\n</todos>`
    })
    if (text.trim() === "") throw new Error("The knowledge digest came back empty")
    return text.trim()
}

/**
 * The current digest, rewritten only when the knowledge base has a new commit. On any failure the
 * last digest is used, or none: the phone still has to ring.
 */
export const loadKnowledge = async (config: WakeConfig): Promise<string> => {
    const startedAt = Date.now()
    const cached = await readDigest()
    try {
        const sha = await currentCommit()
        if (cached?.sha === sha) {
            log("wake-call.knowledge", { sha, cached: true, ms: Date.now() - startedAt })
            return cached.text
        }
        const text = await summarize(config, sha)
        await writeDigest({ sha, text, at: new Date().toISOString() })
        log("wake-call.knowledge", { sha, cached: false, ms: Date.now() - startedAt })
        return text
    } catch (error) {
        log("wake-call.knowledge-failed", {
            error: describeError(error),
            usingDigestFrom: cached?.at ?? null
        })
        return cached?.text ?? ""
    }
}
