import { createHmac, timingSafeEqual } from "node:crypto"
import { requireEnv } from "../env.ts"

/** The little Twilio this feature touches directly; ElevenLabs runs the calls themselves. */
const twilio = async (path: string, form?: Record<string, string>): Promise<unknown> => {
    const sid = requireEnv("TWILIO_ACCOUNT_SID")
    const credentials = Buffer.from(`${sid}:${requireEnv("TWILIO_AUTH_TOKEN")}`).toString("base64")
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/${path}`, {
        headers: { authorization: `Basic ${credentials}` },
        ...(form === undefined ? {} : { method: "POST", body: new URLSearchParams(form) })
    })
    if (!response.ok) throw new Error(`Twilio request failed with ${response.status}`)
    return response.json()
}

export const callStatus = async (callSid: string): Promise<string> =>
    ((await twilio(`Calls/${encodeURIComponent(callSid)}.json`)) as { status: string }).status

/** Sends incoming calls on our number to `url`. Outgoing calls and texts are not affected. */
export const routeIncomingCalls = async (phoneNumber: string, url: string): Promise<void> => {
    const { incoming_phone_numbers: numbers } = (await twilio(
        `IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phoneNumber)}`
    )) as { incoming_phone_numbers: { sid: string }[] }
    const [number] = numbers
    if (number === undefined) throw new Error("This Twilio account does not own that number")
    await twilio(`IncomingPhoneNumbers/${number.sid}.json`, { VoiceUrl: url, VoiceMethod: "POST" })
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
