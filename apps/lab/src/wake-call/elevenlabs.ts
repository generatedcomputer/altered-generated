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

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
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
        tts: { voice_id: config.voiceId, model_id: config.ttsModel },
        //  Off: a speculative turn runs our tools before he has finished speaking.
        //  Tight: answer quickly, and stop waiting on a trailing sentence after 3 seconds.
        turn: {
            speculative_turn: false,
            turn_eagerness: "eager",
            turn_timeout: 3,
            silence_end_call_timeout: 90
        },
        conversation: { max_duration_seconds: 1800 }
    },
    //  Each call brings its own opening line and session id.
    platform_settings: {
        overrides: {
            conversation_config_override: { agent: { first_message: true } },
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

/**
 * Hands a Twilio number to ElevenLabs. ElevenLabs then places calls from it with the given
 * credentials and streams the audio itself; nothing needs configuring on the Twilio side for
 * outbound calls.
 */
export const importTwilioNumber = (input: {
    label: string
    phoneNumber: string
    accountSid: string
    authToken: string
}) =>
    request<{ phone_number_id: string }>("POST", "/v1/convai/phone-numbers", {
        provider: "twilio",
        label: input.label,
        phone_number: input.phoneNumber,
        sid: input.accountSid,
        token: input.authToken,
        //  Voice only: the number's texts stay with whoever owns them.
        enable_sms: false
    })

export const startOutboundCall = (input: {
    agentId: string
    phoneNumberId: string
    to: string
    firstMessage: string
    sessionId: string
}) =>
    request<{ success: boolean; message: string; conversation_id?: string; callSid?: string }>(
        "POST",
        "/v1/convai/twilio/outbound-call",
        {
            agent_id: input.agentId,
            agent_phone_number_id: input.phoneNumberId,
            to_number: input.to,
            conversation_initiation_client_data: {
                conversation_config_override: { agent: { first_message: input.firstMessage } },
                //  Comes back with every turn as `elevenlabs_extra_body`.
                custom_llm_extra_body: { session: input.sessionId }
            }
        }
    )

export type Voice = {
    voice_id: string
    name: string
    category?: string
    labels?: Record<string, string>
    preview_url?: string
}

export const listVoices = () => request<{ voices: Voice[] }>("GET", "/v1/voices")
