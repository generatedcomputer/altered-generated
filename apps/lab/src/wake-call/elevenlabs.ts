import { requireEnv } from "../env.ts"
import type { WakeConfig } from "./store.ts"

/**
 * The few ElevenLabs Agents endpoints this feature uses. ElevenLabs runs speech-to-text,
 * turn-taking, text-to-speech, and the Twilio leg; the conversation itself is our own agent loop,
 * reached through the agent's "custom LLM" setting.
 */
const BASE = "https://api.elevenlabs.io"

export class ElevenLabsError extends Error {
    readonly path: string
    readonly status: number

    constructor(path: string, status: number, detail: string) {
        super(`ElevenLabs ${path} failed with ${status}: ${detail}`)
        this.path = path
        this.status = status
    }
}

const send = async (method: string, path: string, body?: unknown): Promise<string> => {
    const response = await fetch(`${BASE}${path}`, {
        method,
        headers: {
            "xi-api-key": requireEnv("ELEVENLABS_API_KEY"),
            ...(body === undefined ? {} : { "content-type": "application/json" })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const text = await response.text()
    if (!response.ok) throw new ElevenLabsError(path, response.status, text)
    return text
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const text = await send(method, path, body)
    return (text === "" ? {} : JSON.parse(text)) as T
}

/** Stores the bearer token ElevenLabs sends to our custom LLM endpoint as a workspace secret. */
export const createSecret = (name: string, value: string) =>
    request<{ secret_id: string }>("POST", "/v1/convai/secrets", { type: "new", name, value })

/** The agent's full settings, derived from the wake-call config. */
const agentBody = (config: WakeConfig, llmUrl: string, secretId: string) => ({
    name: "lab wake call",
    conversation_config: {
        agent: {
            first_message: config.firstMessage,
            language: "en",
            prompt: {
                //  Ignored: the lab server builds the real instructions on every turn.
                prompt: "Instructions are supplied by the custom LLM server.",
                llm: "custom-llm",
                custom_llm: {
                    url: llmUrl,
                    model_id: config.llmModel,
                    api_key: { secret_id: secretId }
                },
                //  The default is 4 seconds, after which ElevenLabs drops the turn and asks again.
                cascade_timeout_seconds: 15,
                built_in_tools: {
                    end_call: {
                        type: "system",
                        name: "end_call",
                        description: "",
                        params: { system_tool_type: "end_call" }
                    }
                }
            }
        },
        //  The telephone's own format. Twilio accepts nothing else.
        asr: { user_input_audio_format: "ulaw_8000" },
        tts: {
            voice_id: config.voiceId,
            model_id: config.ttsModel,
            agent_output_audio_format: "ulaw_8000"
        },
        //  Off: a speculative turn runs our tools before he has finished speaking.
        //  Eager: answer quickly. If he says nothing for 15 seconds, check in; after 90, hang up.
        turn: {
            speculative_turn: false,
            turn_eagerness: "eager",
            turn_timeout: 15,
            silence_end_call_timeout: 90
        },
        conversation: { max_duration_seconds: config.maxMinutes * 60 }
    },
    //  Each call brings its own opening line, voice, and session id.
    platform_settings: {
        overrides: {
            conversation_config_override: {
                agent: { first_message: true },
                tts: { voice_id: true }
            },
            custom_llm_extra_body: true
        }
    }
})

export const createAgent = (config: WakeConfig, llmUrl: string, secretId: string) =>
    request<{ agent_id: string }>(
        "POST",
        "/v1/convai/agents/create",
        agentBody(config, llmUrl, secretId)
    )

export const updateAgent = (
    agentId: string,
    config: WakeConfig,
    llmUrl: string,
    secretId: string
) =>
    request<{ agent_id: string }>(
        "PATCH",
        `/v1/convai/agents/${encodeURIComponent(agentId)}`,
        agentBody(config, llmUrl, secretId)
    )

/** Tells ElevenLabs about a call Twilio has on the line, and returns the TwiML that joins the two. */
export const registerCall = (input: {
    agentId: string
    from: string
    to: string
    direction: "inbound" | "outbound"
    firstMessage: string
    voiceId: string
    sessionId: string
    mode: string
}): Promise<string> =>
    send("POST", "/v1/convai/twilio/register-call", {
        agent_id: input.agentId,
        from_number: input.from,
        to_number: input.to,
        direction: input.direction,
        conversation_initiation_client_data: {
            conversation_config_override: {
                agent: { first_message: input.firstMessage },
                tts: { voice_id: input.voiceId }
            },
            //  Comes back with every turn as `elevenlabs_extra_body`.
            custom_llm_extra_body: { session: input.sessionId, mode: input.mode }
        }
    })

export type Conversation = {
    id: string
    status: string
    /** Unix seconds. */
    startedAt: number
    seconds: number
    inbound: boolean
    /** False for a rehearsal over the web. */
    phone: boolean
    /** Null on calls made before the mode was recorded. */
    mode: string | null
    /** Our own id for the call. */
    session: string | null
    lines: { role: "user" | "assistant"; content: string; at: number }[]
}

/** Every conversation, newest first, without what was said. */
export const listConversations = async (agentId: string): Promise<Conversation[]> => {
    const all: Conversation[] = []
    let cursor: string | null = null
    do {
        const page: {
            conversations: {
                conversation_id: string
                status: string
                start_time_unix_secs: number
                call_duration_secs: number
                direction?: string | null
            }[]
            next_cursor?: string | null
            has_more: boolean
        } = await request(
            "GET",
            `/v1/convai/conversations?agent_id=${encodeURIComponent(agentId)}&page_size=100${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}`
        )
        all.push(
            ...page.conversations.map(item => ({
                id: item.conversation_id,
                status: item.status,
                startedAt: item.start_time_unix_secs,
                seconds: item.call_duration_secs,
                inbound: item.direction === "inbound",
                phone: false,
                mode: null,
                session: null,
                lines: []
            }))
        )
        cursor = page.has_more ? (page.next_cursor ?? null) : null
    } while (cursor !== null)
    return all
}

export const readConversation = async (id: string): Promise<Conversation> => {
    const body = await request<{
        status: string
        metadata: {
            start_time_unix_secs: number
            call_duration_secs: number
            phone_call?: { direction?: string } | null
        }
        conversation_initiation_client_data?: {
            custom_llm_extra_body?: { mode?: string; session?: string } | null
        } | null
        transcript: { role: string; message: string | null; time_in_call_secs: number }[]
    }>("GET", `/v1/convai/conversations/${encodeURIComponent(id)}`)
    const { metadata } = body
    return {
        id,
        status: body.status,
        startedAt: metadata.start_time_unix_secs,
        seconds: metadata.call_duration_secs,
        inbound: metadata.phone_call?.direction === "inbound",
        phone: metadata.phone_call != null,
        mode: body.conversation_initiation_client_data?.custom_llm_extra_body?.mode ?? null,
        session: body.conversation_initiation_client_data?.custom_llm_extra_body?.session ?? null,
        lines: body.transcript.flatMap(({ role, message, time_in_call_secs: at }) => {
            const content = (message ?? "").trim()
            if (content === "" || content === "...") return []
            return [
                { role: role === "user" ? ("user" as const) : ("assistant" as const), content, at }
            ]
        })
    }
}

export type Voice = {
    voice_id: string
    name: string
    category?: string
    labels?: Record<string, string>
    preview_url?: string
}

export const listVoices = () => request<{ voices: Voice[] }>("GET", "/v1/voices")

export const readVoice = (voiceId: string) =>
    request<Voice>("GET", `/v1/voices/${encodeURIComponent(voiceId)}`)

/**
 * ElevenLabs refuses an instant voice clone ("cloned") on an agent that uses a custom LLM, which
 * every call here does. A professional clone or a library voice works.
 */
export const assertCallVoice = async (voiceId: string): Promise<void> => {
    const voice = await readVoice(voiceId)
    if (voice.category === "cloned")
        throw new Error(
            `${voice.name} is an instant voice clone. ElevenLabs does not allow those with our own conversation model; use a professional clone or a library voice.`
        )
}
