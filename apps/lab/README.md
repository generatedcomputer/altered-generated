# Lab

A small server for prototyping features end to end. Generated, like everything in this repository.
Each feature mounts its routes in `src/index.ts`, adds commands to `src/cli.ts`, and keeps its
state in Upstash Redis under `lab:<feature>:*`.

## Wake call

A phone call that gets you out of bed.

```
QStash (once or daily) -> POST /wake-call/dial -> ElevenLabs outbound call over Twilio -> your phone
                                  each turn: ElevenLabs -> POST /wake-call/llm -> ToolLoopAgent -> speech
```

- ElevenLabs Agents handles speech-to-text, turn-taking, interruptions, text-to-speech, and the
  Twilio leg. The agent's LLM is set to "custom LLM", pointing at this server, so the conversation
  is our own AI SDK loop.
- Config (model, how long it may think, time zone, persona, private context, voice) lives in Redis, so a deployed server
  picks up a change on the next call.
- The only number it ever dials is `OPERATOR_PHONE_NUMBER`.

### Commands

```
pnpm lab config init | show | set <key> <value> | context <file>
pnpm lab voices
pnpm lab agent sync
pnpm lab phone import
pnpm lab call now | at <when> | daily <HH:mm> | list | cancel <id>
pnpm lab log
pnpm lab:dev
```

`<when>` is a local time (`2026-12-14T04:00`), an ISO time with an offset, or `in 2h 30m`.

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
3. `pnpm lab agent sync` creates the ElevenLabs agent; `pnpm lab phone import` hands it the Twilio
   number.
4. `pnpm lab call now`.

To test a local server instead, run `pnpm lab:dev` behind a tunnel, set `LAB_PUBLIC_URL` to the
tunnel URL, and run `pnpm lab agent sync`. Sync again with the production URL afterwards.
