# Lab

A small server for prototyping features end to end. Generated, like everything in this repository.
Each feature mounts its routes in `src/index.ts`, adds commands to `src/cli.ts`, and keeps its
state in Upstash Redis under `lab:<feature>:*`.

## Wake call

A phone call that gets you out of bed, and a second mode, Koa: the same voice as an open assistant.

- **morning** (default): wakes you, gets a plan, rings again until you are up.
- **koa**: open conversation, no script, no ringing again. `--koa` on any call, or ring the number
  yourself and it picks up.

```
QStash (once or daily) -> POST /wake-call/dial -> Twilio -> your phone
      you pick up, or you ring us: Twilio -> /wake-call/answered or /incoming -> joined to ElevenLabs
                                  each turn: ElevenLabs -> POST /wake-call/llm -> ToolLoopAgent -> speech
```

- ElevenLabs Agents handles speech-to-text, turn-taking, interruptions, and text-to-speech. Our server
  places and answers the calls on Twilio itself and joins each one to ElevenLabs. The agent's LLM is set to "custom LLM", pointing at this server, so the conversation
  is our own AI SDK loop.
- Config (model, how long it may think, time zone, persona, private context, voice) lives in Redis, so a deployed server
  picks up a change on the next call.
- The only number it ever dials is `OPERATOR_PHONE_NUMBER`, and it only talks on calls it started: each
  carries a random session id, and a turn without one is refused. An incoming call is answered only
  from that number. Caller id can be faked; the owner accepted that risk for his own line (D380).
- **Ringing again:** Twilio reports the moment a call ends. Unless he confirmed a plan, booked a
  callback, or was let go for a real reason, it rings straight back. A goodbye or hang-up from the
  caller does not end a morning call: it only rings again. It gives up after `maxAttempts` (30)
  missed calls in a row, or `maxCalls` (80) in all; picking up starts the misses again. A check
  every minute is the safety net.
- **One chain at a time:** a morning call starts a ring chain, held in Redis. While one is ringing
  him, a second schedule or a call booked twice is not placed, and a forked chain stops.
- **Stalling:** a morning call stays on the line `stallMinutes` (7) while he is not up, then says it
  is hanging up and rings straight back, so the ringtone does the work. The server hangs up itself
  two minutes later if the caller has not.
- **Sleep:** a one-off call records when it was booked, about when he went to sleep. Past
  `minSleepHours` (6) there is no renegotiating: no later call is offered or accepted. Under it, he
  may ask for one. Daily calls count as enough sleep. A callback keeps the first booking time.
- **Let go early:** if he is up and has a real reason to go (family, something urgent, work), the
  caller lets him go without the plan, and the log records why. Tiredness is never a reason.
- **The approach:** the caller wakes his mind first, with hooks from his work, instead of repeating
  orders, and never asks the same thing twice on a call.
- **Voicemail:** Twilio listens for a greeting in the background and the server hangs up on a machine.
- **Limits:** it checks in after 15 seconds of quiet, hangs up after 90, and a call runs at most
  `maxMinutes` (120). It tells him when about six minutes are left.
- **Searching mid-call:** `look_up` starts a second agent (Haiku 5.5, its own context) over the whole
  knowledge base held in memory, and returns at once. The turn stays open and the answer is spoken as
  soon as it lands, with a short update every 15 seconds. If he talks meanwhile, a newer turn takes over.

- **His letter (D404):** the letter and its recording live in the private knowledge base (`letterPath`,
  `letterAudioPath`). The morning call texts him a link once his plan is in, asks if he is ready, then
  hands the line to Twilio, which plays the recording, and the call ends. In Koa mode he asks for it: the
  link goes out at once, it plays when he is ready, and Koa comes back on the line afterwards. The voice
  agent is off while it plays, so the recording costs no ElevenLabs credits. The page and the recording
  are reached only by a signed link that expires (seven days for a text, an hour for a call), and are
  never cached or indexed.
- **Alarms in Koa mode:** on the phone, Koa can list, book (once, up to seven days ahead, or daily), and
  cancel his calls, in morning or Koa mode, the same as `call at`, `call daily`, and `call cancel`.
- **Memory between calls:** the server keeps each call word for word as it happens, and summarizes it the
  moment it ends (Sonnet 5.5). Every turn of a later call reads the summaries of the last ten calls within
  seven days, in one request. If he calls back before the summary is ready, the words themselves are used, so
  it never starts without the last call. The newest call beats the notes, until the call is copied into
  the knowledge base. `pnpm lab memory` shows what the next call will remember.
- **Transcripts:** ElevenLabs keeps every call. `pnpm lab transcripts` copies new ones into the private
  knowledge base checkout beside this repository, which needs only `apps/lab/.env.local`. The voice
  agent itself can read the knowledge base but never write to it.
- Before dialing, the server reads the private knowledge base (summary cached by commit), then plans
  a fresh opener and angles, so no two calls match and nothing slow happens on the line. If either
  step fails the call still goes out.

### Commands

```
pnpm lab call now                      ring now
pnpm lab call now "go easy, I'm sick"  ring now, with a note that steers this one call
pnpm lab call now --koa                the open assistant
pnpm lab call resume                   carry on the last conversation where it stopped
pnpm lab call now --once               a morning call that does not ring again
pnpm lab call stop                     stop ringing again for calls already made
pnpm lab call at "in 5m"               ring once, through the scheduler
pnpm lab call at 2026-12-16T04:00      local time, or ISO with an offset
pnpm lab call daily 04:00              ring every day
pnpm lab call list | cancel <id>       see or cancel what is scheduled
pnpm lab letter link                   a fresh link to his letter; `letter text` texts it to him
pnpm lab memory                        what the next call remembers of the last ones
pnpm lab transcripts                   save new calls to the knowledge base (sources/calls)
pnpm lab ask <question>                search the knowledge base the way a call does
pnpm lab knowledge                     what the caller knows about the work today
pnpm lab log                           recent wake confirmations
pnpm lab:rehearse koa                  the same in Koa mode, with a search
pnpm lab:rehearse                      a spoken test with no phone, saved as a WAV in apps/lab

pnpm lab config show
pnpm lab config set llmModel <openrouter id>      then: config set reasoning none|minimal|low|medium
pnpm lab config set maxAttempts 30                missed calls in a row before it gives up
pnpm lab config set stallMinutes 7                time on the line before hanging up to ring again
pnpm lab config set minSleepHours 6               sleep past which no later call is allowed
pnpm lab config set voiceId <id>                  the morning voice; ids from: pnpm lab voices
pnpm lab config set koaVoiceId <id>               the Koa voice
pnpm lab config set persona "<text>"               and koaPersona
pnpm lab config reset persona                     back to the default in persona.ts
pnpm lab config context context.local.md
```

Config changes apply to the next call without a deploy. `call now` runs from this machine; scheduled
calls run on the server and do not need it. `agent sync` and `phone answer` are setup only.

### Choosing a model

Use one with thinking off: thinking adds 2 to 4 seconds of silence once a call gets going. Tested
2026-12-14 on six situations, eight runs each, scoring the right tool call (save the plan, hang up,
schedule a callback): Sonnet 5 46/48, Haiku 5.5 41/48 (once read its reasoning aloud), GPT-6.1 Terra
37/48, GPT-5.4 mini 28/48 (forgets to hang up; once read JSON aloud). Sonnet 5.5, GLM 5.3 Flash, and
Gemini 3.8 Flash cannot turn thinking off.

### Deployment

Production is `https://generated-lab.vercel.app`, project `generated-lab` on the Generated Computer
Vercel team. It is not linked to git: a push does not deploy. From the repository root:

```
set -a; . apps/lab/.env.local; set +a
VERCEL_ORG_ID=team_pXupCFZg7PgjbRtGurBP4Vpb VERCEL_PROJECT_ID=prj_odCMasFg2GFwEuoMGBoyNWT4olkv \
  pnpm dlx vercel@latest deploy --prod --yes --token "$VERCEL_TOKEN"
```

The root `.vercelignore` keeps private local files out of the upload.

### Setup on a fresh account

1. Copy `.env.example` to `.env.local` and fill it in; set the same values on the Vercel project.
2. `pnpm lab config init`, then `pnpm lab config context context.local.md` (git ignores that file;
   the path is relative to `apps/lab`).
3. `pnpm lab agent sync` creates the ElevenLabs agent; `pnpm lab phone answer` points the Twilio
   number's incoming calls at us.
4. `pnpm lab call now`.

To test a local server instead, run `pnpm lab:dev` behind a tunnel, set `LAB_PUBLIC_URL` to the
tunnel URL, and run `pnpm lab agent sync`. Sync again with the production URL afterwards.
