import { createHmac, timingSafeEqual } from "node:crypto"
import { requireEnv } from "../env.ts"

/** Twilio carries the calls. It tells our server when one is answered, by whom, and when it ends. */
const twilio = async (path: string, form?: Record<string, string>): Promise<unknown> => {
    const sid = requireEnv("TWILIO_ACCOUNT_SID")
    const credentials = Buffer.from(`${sid}:${requireEnv("TWILIO_AUTH_TOKEN")}`).toString("base64")
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/${path}`, {
        headers: { authorization: `Basic ${credentials}` },
        ...(form === undefined ? {} : { method: "POST", body: new URLSearchParams(form) })
    })
    if (!response.ok) {
        const { message } = (await response.json().catch(() => ({}))) as { message?: string }
        throw new Error(`Twilio request failed with ${response.status}: ${message ?? "no detail"}`)
    }
    return response.json()
}

/**
 * Rings `to`. Twilio asks `answeredUrl` what to do once someone picks up, listens in the background
 * for a voicemail greeting and reports it to `machineUrl`, and reports the end to `endedUrl`.
 */
export const dial = async (input: {
    from: string
    to: string
    answeredUrl: string
    machineUrl: string
    endedUrl: string
}): Promise<string> => {
    const { sid } = (await twilio("Calls.json", {
        From: input.from,
        To: input.to,
        Url: input.answeredUrl,
        StatusCallback: input.endedUrl,
        StatusCallbackEvent: "completed",
        //  In the background, so he hears the caller the moment he picks up.
        MachineDetection: "Enable",
        AsyncAmd: "true",
        AsyncAmdStatusCallback: input.machineUrl,
        //  A greeting starts quickly and runs on. Someone who lets the opening line play, then
        //  answers with a full sentence, must not be mistaken for one and hung up on.
        MachineDetectionSilenceTimeout: "3000",
        MachineDetectionSpeechThreshold: "3500"
    })) as { sid: string }
    return sid
}

/** Texts his own phone from our number. Nothing else is ever texted, and only to him. */
export const textOperator = async (body: string): Promise<string> => {
    const { sid } = (await twilio("Messages.json", {
        From: requireEnv("TWILIO_PHONE_NUMBER"),
        To: requireEnv("OPERATOR_PHONE_NUMBER"),
        Body: body
    })) as { sid: string }
    return sid
}

export const callStatus = async (callSid: string): Promise<string> =>
    ((await twilio(`Calls/${encodeURIComponent(callSid)}.json`)) as { status: string }).status

export const hangUp = async (callSid: string): Promise<void> => {
    await twilio(`Calls/${encodeURIComponent(callSid)}.json`, { Status: "completed" })
}

/** Sends incoming calls, and the report that one ended, to us. Texts are not affected. */
export const routeIncomingCalls = async (
    phoneNumber: string,
    url: string,
    endedUrl: string
): Promise<void> => {
    const { incoming_phone_numbers: numbers } = (await twilio(
        `IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phoneNumber)}`
    )) as { incoming_phone_numbers: { sid: string }[] }
    const [number] = numbers
    if (number === undefined) throw new Error("This Twilio account does not own that number")
    await twilio(`IncomingPhoneNumbers/${number.sid}.json`, {
        VoiceUrl: url,
        VoiceMethod: "POST",
        StatusCallback: endedUrl,
        StatusCallbackMethod: "POST"
    })
}

/** Twilio signs the exact URL followed by every form field, sorted by name. */
export const isFromTwilio = (
    signature: string | undefined,
    url: string,
    form: Record<string, string>
): boolean => {
    const payload = Object.keys(form)
        .sort()
        .reduce((text, name) => text + name + form[name], url)
    const expected = createHmac("sha1", requireEnv("TWILIO_AUTH_TOKEN")).update(payload).digest()
    const given = Buffer.from(signature ?? "", "base64")
    return given.length === expected.length && timingSafeEqual(given, expected)
}
