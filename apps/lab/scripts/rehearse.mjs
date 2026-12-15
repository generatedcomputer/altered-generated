import { writeFileSync } from "node:fs"
import { prepareBrief } from "../src/wake-call/brief.ts"
import { forget } from "../src/wake-call/memory.ts"
import { createSession } from "../src/wake-call/session.ts"
import { readConfig } from "../src/wake-call/store.ts"

//  A spoken rehearsal without a phone: a stock voice plays him, streamed to the live ElevenLabs
//  agent in real time. Prints the transcript and the silence before each reply, and records both
//  sides to a WAV. Uses about 80 seconds of ElevenLabs credit, and writes to the real wake log.
const KEY = { "xi-api-key": process.env.ELEVENLABS_API_KEY },
    out = "rehearsal.wav"
const print = line => process.stdout.write(`${line}\n`)
const stored = await (
    await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/get/lab:wake-call:resources`, {
        headers: { authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}` }
    })
).json()
const agent = JSON.parse(stored.result).agentId
const RATE = 8000,
    ME = "iP95p4xoKVk53GoZ742B"
//  Both sides use the telephone's format, 8 kHz mu-law, where 0xff is silence.
const fromUlaw = byte => {
    const u = ~byte & 0xff
    const size = ((((u & 0x0f) << 3) + 0x84) << ((u >> 4) & 7)) - 0x84
    return u & 0x80 ? -size : size
}
const koa = process.argv.includes("koa")
//  null is a turn he stays silent on.
const lines = koa
    ? [
          "Hey. I've got a question for you. What were the biggest aha moments I had while figuring out ALTERED? The ones I could build marketing on.",
          "Cool, cool. What do you think is the main thing people would get out of it?",
          "Gotcha. Alright, that's all I needed. Talk later."
      ]
    : [
          "Ugh. What time is it? I barely slept, man.",
          "Okay, okay. I'm standing, the lights are on.",
          "I'll make a coffee, then fix the sort order on the thought list. That's the first block.",
          "Nope, that's it. Hang up, I'm going to work."
      ]
const request = { mode: koa ? "koa" : "morning", reason: "a rehearsal", attempt: 1, redial: false }
const config = await readConfig()
const brief = await prepareBrief(config, request)
const session = await createSession(request, brief)
const speech = []
for (const text of lines) {
    if (text === null) {
        speech.push(null)
        continue
    }
    const r = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${ME}?output_format=ulaw_8000`,
        {
            method: "POST",
            headers: { ...KEY, "content-type": "application/json" },
            body: JSON.stringify({ text, model_id: "eleven_flash_v2_5" })
        }
    )
    if (!r.ok) {
        print("tts", r.status, (await r.text()).slice(0, 300))
        process.exit(1)
    }
    speech.push(Buffer.from(await r.arrayBuffer()))
}
const { signed_url } = await (
    await fetch(
        `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${agent}`,
        { headers: KEY }
    )
).json()
const ws = new WebSocket(signed_url),
    t0 = Date.now(),
    now = () => Date.now() - t0
const tracks = []
let playEnd = 0,
    turn = 0,
    current = null,
    offset = 0,
    spokeEnd = null,
    armed = true,
    id
const send = o => ws.readyState === 1 && ws.send(JSON.stringify(o))
ws.onopen = () => {
    send({
        type: "conversation_initiation_client_data",
        conversation_config_override: {
            agent: { first_message: brief.opener },
            tts: { voice_id: koa ? config.koaVoiceId : config.voiceId }
        },
        custom_llm_extra_body: { session }
    })
    let sent = 0
    const start = Date.now()
    setInterval(() => {
        // real time microphone, 100ms frames, silence when not speaking
        while (sent < (Date.now() - start) / 100) {
            sent++
            if (!current && !armed && turn < speech.length && now() > playEnd + 700) {
                current = speech[turn]
                offset = 0
                if (current) tracks.push([now(), current])
                print(`[${(now() / 1000).toFixed(1)}s] ME: ${lines[turn] ?? "(says nothing)"}`)
                turn++
                armed = true
            }
            const frame = Buffer.alloc(800, 0xff)
            if (current) {
                current.copy(frame, 0, offset, offset + 800)
                offset += 800
                if (offset >= current.length) {
                    current = null
                    spokeEnd = now()
                }
            }
            send({ user_audio_chunk: frame.toString("base64") })
        }
    }, 50)
}
ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.type === "ping") send({ type: "pong", event_id: m.ping_event.event_id })
    else if (m.type === "audio") {
        const b = Buffer.from(m.audio_event.audio_base_64, "base64"),
            at = Math.max(now(), playEnd)
        if (spokeEnd !== null) {
            print(`   >> silence before reply: ${now() - spokeEnd}ms`)
            spokeEnd = null
        }
        tracks.push([at, b])
        playEnd = at + (b.length / RATE) * 1000
        armed = false
    } else if (m.type === "agent_response")
        print(`[${(now() / 1000).toFixed(1)}s] AGENT: ${m.agent_response_event.agent_response}`)
    else if (m.type === "user_transcript")
        print(`   heard: ${m.user_transcription_event.user_transcript}`)
    else if (m.type === "conversation_initiation_metadata") {
        id = m.conversation_initiation_metadata_event.conversation_id
        print(id)
    } else print("  ", m.type, JSON.stringify(m).slice(0, 220))
}
const finish = async () => {
    //  Made-up talk must not turn up as a memory on a real call.
    await forget(session)
    const end = (Math.max(...tracks.map(([a, b]) => (a * RATE) / 1000 + b.length)) + RATE) | 0,
        mix = new Int16Array(end)
    for (const [a, b] of tracks) {
        const o = ((a * RATE) / 1000) | 0
        for (let i = 0; i < b.length; i++)
            if (o + i < end)
                mix[o + i] = Math.max(-32768, Math.min(32767, mix[o + i] + fromUlaw(b[i])))
    }
    const h = Buffer.alloc(44)
    h.write("RIFF")
    h.writeUInt32LE(36 + end * 2, 4)
    h.write("WAVEfmt ", 8)
    h.writeUInt32LE(16, 16)
    h.writeUInt16LE(1, 20)
    h.writeUInt16LE(1, 22)
    h.writeUInt32LE(RATE, 24)
    h.writeUInt32LE(RATE * 2, 28)
    h.writeUInt16LE(2, 32)
    h.writeUInt16LE(16, 34)
    h.write("data", 36)
    h.writeUInt32LE(end * 2, 40)
    writeFileSync(out, Buffer.concat([h, Buffer.from(mix.buffer)]))
    process.exit()
}
ws.onclose = e => {
    print(`[${(now() / 1000).toFixed(1)}s] closed by server: ${e.code} ${e.reason}`)
    finish()
}
setTimeout(() => {
    print("gave up after 150s")
    finish()
}, 150000)
