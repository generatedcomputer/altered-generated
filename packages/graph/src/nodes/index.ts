import { defineNodes } from "../model/node.ts"

/**
 * The feature graph's content: what this repository actually is, right now.
 *
 * @remarks
 * Authoring order is meaningful. Domains read top-down, and within a domain, children read in
 * composition order, because smaller pieces compose into larger ones.
 *
 * This file is the contract. Nodes are written before the code they describe, and reconciled with
 * reality before every merge.
 */
const nodes = defineNodes([
    //  === Governance ===

    {
        id: "governance",
        title: "Governance",
        description:
            "The contracts that steer every agent session: what may be touched, what has been decided, and what is still open. Nothing in this repo is built without them.",
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: true } }
    },
    {
        id: "governance-operating-contract",
        parent: "governance",
        title: "Operating contract",
        description:
            "The rules an agent reads first: the hard wall around the hand-written core, default-deny on external writes, the git policy, the quality bar, and the itemised security pass. CLAUDE.md only points Claude Code at it (D151).",
        sources: ["AGENTS.md", "CLAUDE.md"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: true } }
    },
    {
        id: "governance-knowledge-base",
        parent: "governance",
        title: "Knowledge base",
        description:
            "The durable memory of the project: locked decisions with their reasoning, the open-question register, the owner's compass and macro plan, the direction record, guardrails and resource inventory, prior-art failures to avoid, the resume file, the execution plans, and verbatim source archives. Private since D158: it lives in generatedcomputer/altered-knowledge-base, and this public repository holds only the README pointing at it and the feature graph. Written so a restarted session loses nothing.",
        sources: ["README.md", "knowledge/feature-graph.md"],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: true },
            docs: {
                title: "Knowledge base",
                description: "Decisions, constraints, open questions, prior art, and current state."
            }
        }
    },

    //  === Platform ===

    {
        id: "platform",
        title: "Platform",
        description:
            "Runtime foundations shared by every surface: configuration, provisioning readiness, and observability.",
        status: "in-progress"
    },
    {
        id: "platform-configuration",
        parent: "platform",
        title: "Configuration",
        description:
            "Declares every environment variable exactly once and exposes typed, per-capability config groups. Capability groups have no defaults, so a missing credential fails loudly on the route that needs it instead of silently degrading the system.",
        sources: ["packages/core/src/config.ts", ".env.example"],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: true, tests: false, security: true },
            remarks: [
                "Secrets are wrapped in Redacted so they cannot be printed by accident.",
                "Only the runtime group carries defaults, and every default is inert: outbound writes default to off."
            ]
        }
    },
    {
        id: "platform-readiness",
        parent: "platform",
        title: "Provisioning readiness",
        description:
            "Reports which capabilities are fully configured and which environment variables are absent, by name only. Makes provisioning verifiable without deploying a feature and waiting for it to break.",
        sources: ["packages/core/src/readiness.ts"],
        relations: [{ type: "uses", to: "platform-configuration" }],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: true, tests: false, security: true },
            remarks: ["Reads names, never values, so it cannot leak a secret."]
        }
    },
    {
        id: "platform-observability",
        parent: "platform",
        title: "Observability and request execution",
        description:
            "Structured JSON logging in deployed environments, readable output locally, a single entry point that runs a request-scoped effect and logs the full cause of any failure before it propagates, and a command-line runner that keeps logs on stderr, uncoloured, so a printed transcript stays clean.",
        sources: ["packages/core/src/runtime.ts"],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: false, security: true },
            todos: [
                {
                    text: "Add correlation ids propagated through every request and log line.",
                    priority: 2
                },
                { text: "Add tracing spans once there is more than one hop to trace.", priority: 4 }
            ]
        }
    },
    {
        id: "platform-package",
        parent: "platform",
        title: "Core package definition",
        description: "Manifest and TypeScript configuration for the shared platform package.",
        sources: ["packages/core/package.json", "packages/core/tsconfig.json"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },

    //  === Web ===

    {
        id: "web",
        title: "Web application",
        description:
            "The single deployed surface. It serves the public site, the operator dashboard, and the API routes including inbound webhooks, so there is one deployment and one set of environment variables.",
        status: "in-progress"
    },
    {
        id: "web-application-shell",
        parent: "web",
        title: "Application shell",
        description:
            "Next.js configuration and the root layout, including the typeface declarations (Geist Mono from the geist package, and Berkeley Mono kept declared but unused, D139), the theme colour, and the temporary redirect from the root to the campaign page at /koa. Next's own agent-instruction generation is disabled here, because a nested instruction file would sit below the operating contract and dilute it.",
        sources: [
            "apps/web/package.json",
            "apps/web/tsconfig.json",
            "apps/web/next.config.ts",
            "apps/web/src/app/layout.tsx",
            "apps/web/src/app/icon.svg"
        ],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: false, security: true },
            remarks: ["Indexing stays disabled until the owner approves the copy."]
        }
    },
    {
        id: "web-visual-system",
        parent: "web",
        title: "Visual system",
        description:
            "Markdown-inspired (D136, pass two D139, pass three D152): 13px for every piece of text on a 1.5 line height, every vertical measurement a multiple of one line, a 66ch measure, and 40px side insets. The typeface is one CSS variable, --font-mono, currently pointing at Geist Mono (a trial); Berkeley Mono stays declared beside it so flipping back is one line. Headings are not larger; they are bold and pure white (pure black in light mode) while body text is grey, and markdown syntax marks (#, **, >, front-matter fences) take the muted grey so they recede. One zero-chroma neutral ramp resolved through light-dark: dark is a #101010 background, and the body grey clears 4.5:1 against both backgrounds. Links are white and underlined only on hover or focus; the one exception is the access link, #ff8000 orange and bold (D152), with a milder khaki near #9f9361 noted as a later refinement. The amber accent is used only for selection and focus.",
        sources: ["apps/web/src/app/globals.css", "apps/web/public/fonts/**"],
        status: "in-progress",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" },
            ui: { brandPalette: true, radiusRule: true, responsive: true },
            todos: [
                {
                    text: "Owner review of pass three (D152) on his devices, and the Geist Mono trial against Berkeley Mono.",
                    priority: 1
                },
                {
                    text: "The #ff8000 access link measures 7.6:1 on #101010 but 2.4:1 on the light #fafafa, under the 4.5:1 floor. Dark is fine; the light scheme needs his call (a darker orange there, or dark-only).",
                    priority: 1
                },
                {
                    text: "Two differences from pierre.computer left for him: pierre's syntax marks are fainter than its body text (ours share the body grey), and pierre left-aligns its column at wide widths (ours stays centred).",
                    priority: 2
                },
                {
                    text: "Confirm dark-first against the current system-preference behaviour. His notes specify a dark grey background; the page currently follows the reader's setting.",
                    priority: 2
                },
                {
                    text: "Confirm the border radius rule. Zero was an agent assumption, not a stated preference.",
                    priority: 2
                },
                {
                    text: "Confirm the accent (Q39, open). Currently a warm amber, which lands on 'human' in his semantic colour map, but chosen by taste rather than from it. Left untouched by the monochrome change (D118).",
                    priority: 3
                },
                {
                    text: "Consider an ASCII, dither, or CRT treatment for the hero. Among his most repeated visual requests, and entirely absent so far.",
                    priority: 3
                }
            ],
            remarks: [
                "No motion: the blinking cursor was dropped with the lettered logo (D136).",
                "Grounded in knowledge/design-reference.md, which ranks his stated preferences and lists where this implementation currently conflicts with them."
            ]
        }
    },
    {
        id: "web-site-copy",
        parent: "web",
        title: "Site copy",
        description:
            "Every word on the public site, in one module, drafted for the owner's review (D136) and held in pass two (D139: splits and small trims only): the front-matter logo, the tagline, the introduction on what Koa is, the early access program (Layer 1 mentioned without a price, D127), who this is for and who it is not for, the frequently asked questions, and the footer line. Every claim carries its decision id in a comment beside it. No price, no date, no revenue outcome.",
        sources: ["apps/web/src/site/content.ts"],
        status: "in-progress",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" },
            todos: [
                { text: "Owner approval of every line before indexing is enabled.", priority: 1 },
                {
                    text: "Owner picks the tagline from the drafted one and its two alternatives.",
                    priority: 1
                },
                {
                    text: "Move the offer facts into a validated data file when the full rewrite states them (plan 04 step 1).",
                    priority: 3
                }
            ],
            remarks: [
                "Already shaped as data rather than markup, so moving it to a store is a swap rather than a rewrite."
            ]
        }
    },
    {
        id: "web-site-primitives",
        parent: "web",
        title: "Site primitives",
        description:
            "The markdown shapes the page is built from: a front-matter block, a heading whose literal '#', '##', or '###' prefix matches its level, prose, bold text inside literal '**' marks, a literal '---' divider, a blockquote with a literal '> ', and a link written as visible '[label](target)' text, optionally prominent (the access link). The markdown syntax is real text, not CSS decoration, so it copies and reads as markdown; the marks are muted and hidden from screen readers, so assistive technology reads only the words. Constraining the vocabulary keeps the layout on the line grid and lets copy stay editable as data.",
        sources: ["apps/web/src/site/primitives.tsx", "apps/web/src/site/primitives.module.css"],
        relations: [{ type: "uses", to: "web-visual-system" }],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: false, security: "n/a" },
            ui: { brandPalette: true, radiusRule: true, responsive: true }
        }
    },
    {
        id: "web-landing-page",
        parent: "web",
        title: "Landing page",
        description:
            "The campaign page at /koa (D136), with the root redirecting there temporarily until a product page takes it (the redirect lives in next.config.ts). Structured as an honest markdown document (D139): a front-matter block as the logo, the tagline as bold body text, the one h1 '# Introduction', then '---'-divided h2 sections for the early access program, who this is for, and frequently asked questions (questions are h3), and the footer 'This page was intentionally generated by AI.' as a markdown blockquote. The only call to action is the markdown link 'Get early access to Koa', in #ff8000 orange and bold, which opens an sms: link to the configured contact number; the thread, not the page, is the funnel (D103). The last question links back to the early access section by anchor. If the contact number is not configured the link renders as plain text with an honest note rather than as a link to nowhere.",
        sources: [
            "apps/web/src/app/koa/page.tsx",
            "apps/web/src/site/landing.tsx",
            "apps/web/src/site/landing.module.css"
        ],
        relations: [
            { type: "composes", to: "web-site-primitives" },
            { type: "uses", to: "web-site-copy" },
            { type: "uses", to: "platform-configuration" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: false, security: true },
            ui: { brandPalette: true, radiusRule: true, responsive: true },
            todos: [
                {
                    text: "Copy review and approval with the owner, then enable indexing.",
                    priority: 1
                },
                {
                    text: "Add the proof section once the staged conversation assets exist.",
                    priority: 2
                },
                {
                    text: "Grow the frequently asked questions from real objections once prospects are texting.",
                    priority: 3
                },
                {
                    text: "Add the 'learn more about our approach to AI authoring' link to the footer once that page exists (D136).",
                    priority: 3
                }
            ],
            remarks: [
                "Statically generated, so the contact number is read at build time and changing it needs a redeploy.",
                "The root redirect is temporary (not permanent) because a product page will take the root later."
            ]
        }
    },
    {
        id: "web-health-endpoint",
        parent: "web",
        title: "Health and readiness endpoint",
        description:
            "Reports liveness and provisioning status. Outside production it names the missing variables so provisioning can be finished quickly; in production it reports only a count, because the set of integrations a system depends on is itself worth not publishing.",
        sources: ["apps/web/src/app/api/health/route.ts"],
        relations: [
            { type: "uses", to: "platform-readiness" },
            { type: "uses", to: "platform-observability" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: false, security: true } }
    },

    //  === Feature graph ===

    {
        id: "feature-graph",
        title: "Feature graph",
        description:
            "A maintained, feature-level mirror of this repository. It lets the owner understand the codebase and its exact state of completion without reading code, and gives agents a contract to build against.",
        status: "in-progress",
        data: {
            docs: {
                title: "Feature graph",
                description:
                    "See knowledge/feature-graph.md for the model and the every-turn procedure."
            }
        }
    },
    {
        id: "feature-graph-model",
        parent: "feature-graph",
        title: "Node model",
        description:
            "Defines what a node is: title, description, dominant parent, typed relations, status, the source paths it accounts for, and dataset-shaped attributes for quality, todos, remarks, interface checks, documentation, and dynamic control keys.",
        sources: ["packages/graph/src/model/node.ts", "packages/graph/src/model/index.ts"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: false, security: "n/a" } }
    },
    {
        id: "feature-graph-integrity-check",
        parent: "feature-graph",
        title: "Integrity and coverage check",
        description:
            "Validates that ids are unique, parents and relations resolve, and no parent cycle exists. Most importantly it enforces coverage: every file tracked by git must be claimed by at least one node, which turns drift into a failed check rather than a later discovery.",
        sources: ["packages/graph/src/model/check.ts"],
        relations: [{ type: "verifies", to: "feature-graph-content" }],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: true, tests: false, security: "n/a" },
            todos: [{ text: "Add a test for the coverage and cycle rules.", priority: 3 }]
        }
    },
    {
        id: "feature-graph-tree-view",
        parent: "feature-graph",
        title: "Tree rendering",
        description:
            "Renders the graph as an ordered, indented tree with status marks and todo counts. Authoring order is preserved rather than sorted, so the reading order follows composition.",
        sources: ["packages/graph/src/model/tree.ts"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: false, security: "n/a" } }
    },
    {
        id: "feature-graph-cli",
        parent: "feature-graph",
        title: "Check command",
        description:
            "The `check:graph` entry point. Prints the tree, groups outstanding quality gaps, and exits non-zero on any integrity or coverage error so the check can gate a merge.",
        sources: ["packages/graph/src/cli.ts"],
        relations: [
            { type: "uses", to: "feature-graph-integrity-check" },
            { type: "uses", to: "feature-graph-tree-view" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: false, security: "n/a" } }
    },
    {
        id: "feature-graph-content",
        parent: "feature-graph",
        title: "Graph content",
        description:
            "The nodes themselves: the current, honest description of everything in this repository.",
        sources: ["packages/graph/src/nodes/index.ts"],
        status: "in-progress",
        data: {
            quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" }
        }
    },
    {
        id: "feature-graph-staleness",
        parent: "feature-graph",
        title: "Staleness and invalidation",
        description:
            "Not built yet. Each node will store a content hash of the files it claims; when that hash changes, every node related by `uses` or `composes` is flagged for re-verification. The motivating case is an inner component changing its padding and every composing component needing a fresh visual check.",
        status: "planned",
        data: {
            todos: [
                { text: "Store per-node source hashes and diff them on check.", priority: 3 },
                {
                    text: "Flag dependents stale, and make clearing a flag a deliberate act.",
                    priority: 3
                },
                {
                    text: "Add a frozen flag so a node that should not drift fails the check when its files change.",
                    priority: 4
                }
            ],
            remarks: [
                "Behaves like a dependency array: only what depends on a change is reconsidered, not the whole tree."
            ]
        }
    },
    {
        id: "feature-graph-scope-verification",
        parent: "feature-graph",
        title: "Minimalism and inherited spec packs",
        description:
            "Not built yet. Verifying that nothing extra was added is as important as verifying the feature works, and requirements that apply to a whole domain should be inherited by its subtree rather than restated on every node.",
        status: "planned",
        data: {
            todos: [
                {
                    text: "Add a minimalism attribute so unjustified scope is visible rather than invisible.",
                    priority: 3
                },
                {
                    text: "Let a subtree inherit a spec pack, so every API node carries the same security clauses by default.",
                    priority: 4
                }
            ]
        }
    },
    {
        id: "feature-graph-package",
        parent: "feature-graph",
        title: "Graph package definition",
        description: "Manifest and TypeScript configuration for the feature graph package.",
        sources: ["packages/graph/package.json", "packages/graph/tsconfig.json"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "feature-graph-dashboard",
        parent: "feature-graph",
        title: "Dashboard view",
        description:
            "Not built yet. The admin dashboard will render the graph as a collapsible tree with status, filterable todos sorted by priority, and the current values of any dynamic controls a node declares.",
        status: "planned",
        data: {
            todos: [
                {
                    text: "Render the tree in the dashboard once authentication exists.",
                    priority: 3
                },
                { text: "Add todo filtering by domain and priority.", priority: 3 }
            ]
        }
    },

    //  === Planned workstreams ===
    //
    //  One root per plan in the private knowledge base (plans/). Each plan names the child nodes it will add when it
    //  is executed; until then the root carries the contract so the graph and the plans agree.

    {
        id: "data-layer",
        title: "Data layer",
        description:
            "Postgres on Neon through Drizzle with a typed database service, the settings store that holds every value a human might change, and later an append-only audit log of operator actions. The database package and the settings store landed early, in plan 08 phase 1; plan 01 adds the audit log.",
        status: "in-progress",
        data: {
            controls: [
                "outbound.imessage",
                "outbound.payments",
                "outbound.publishing",
                "outbound.x"
            ],
            todos: [
                { text: "Audit table for operator actions (plan 01).", priority: 2 },
                {
                    text: "The outbound.* controls above are not read by anything yet; Koa's switch is koa.sendEnabled.",
                    priority: 3
                }
            ]
        }
    },
    {
        id: "data-layer-schema",
        parent: "data-layer",
        title: "Schema and migrations",
        description:
            "The tables every feature writes: persons, their messages, the stored bytes of their media, the event ledger, and settings. Every table holding a person's data carries the person id so reads filter on it at the query. Migrations are generated by drizzle-kit and committed.",
        sources: [
            "packages/db/src/schema.ts",
            "packages/db/drizzle.config.ts",
            "packages/db/drizzle/**"
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: true } }
    },
    {
        id: "data-layer-database",
        parent: "data-layer",
        title: "Database service",
        description:
            "The typed database handle as an Effect service over the Neon HTTP driver, plus the migration runner. The connection string is a redacted secret and its absence is a loud failure.",
        sources: [
            "packages/db/src/client.ts",
            "packages/db/src/migrate.ts",
            "packages/db/src/testing.ts"
        ],
        relations: [
            { type: "uses", to: "data-layer-schema" },
            { type: "uses", to: "platform-configuration" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: true } }
    },
    {
        id: "data-layer-settings",
        parent: "data-layer",
        title: "Settings store",
        description:
            "The one module every dynamic value is read through. Each key is declared once with its schema; a missing or malformed value is a typed failure, never a default that grants anything. A small CLI gets, sets, lists, and seeds values.",
        sources: [
            "packages/db/src/settings.ts",
            "packages/db/src/settings.test.ts",
            "packages/db/src/cli.ts"
        ],
        relations: [{ type: "uses", to: "data-layer-database" }],
        status: "done",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            controls: [
                "koa.sendEnabled",
                "koa.allowlist",
                "koa.systemPrompt",
                "ai.model.koa",
                "ai.model.transcription"
            ],
            todos: [
                {
                    text: "Version the system prompt so an edit can be rolled back (plan 08 design).",
                    priority: 3
                }
            ]
        }
    },
    {
        id: "data-layer-package",
        parent: "data-layer",
        title: "Database package definition",
        description: "Manifest and TypeScript configuration for the database package.",
        sources: [
            "packages/db/package.json",
            "packages/db/tsconfig.json",
            "packages/db/vitest.config.ts"
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "koa",
        title: "Koa MVP",
        description:
            "The generated product (D100): the interactive Koa agent on iMessage through Sendblue, with persistent vector memory, self-scheduled reach-outs by agent judgment (D101), per-conversation concurrency control with a full event ledger, a per-user token budget, the wall (D113), an HITL hold for sensitive turns, and the sms-link funnel entry (D103). Fail-closed everywhere: absent webhook secret rejects, empty allowlist admits nobody, kill switches default off. Plan 08, built in six phases in series; phase 1 (the loop) is the children below.",
        relations: [{ type: "uses", to: "data-layer" }],
        status: "in-progress",
        data: {
            controls: [
                "koa.sendEnabled",
                "koa.allowlist",
                "koa.systemPrompt",
                "koa.spendCapUsd",
                "koa.trialDays",
                "koa.followupDailyCap",
                "koa.burstWindowMs",
                "ai.model.koa",
                "ai.model.embedding",
                "ai.model.sensitiveClassifier",
                "outbound.imessage"
            ],
            todos: [
                { text: "Phase 2: pgvector memory with person-scoped retrieval.", priority: 1 },
                {
                    text: "Phase 3: self-scheduling tool, cron drain, follow-up budget.",
                    priority: 1
                },
                {
                    text: "Phase 4: burst serialisation, idempotent sends, the event ledger.",
                    priority: 1
                },
                {
                    text: "Phase 5: token budget, the wall per Q70, sales lean, HITL hold.",
                    priority: 2
                },
                { text: "Phase 6: /go redirect, public number, cost views.", priority: 2 }
            ]
        }
    },
    {
        id: "koa-ledger",
        parent: "koa",
        title: "Event ledger",
        description:
            "Append-only record of everything the loop does: every inbound, skip, error, generation start and end with model, tokens, and cost, transcription, and outbound, each carrying a correlation id. It exists so a duplicate or timing bug can be diagnosed from data alone (prior art A3, D111). The schema is final now; the burst logic that reads it lands in phase 4.",
        sources: ["packages/koa/src/ledger.ts"],
        relations: [{ type: "uses", to: "data-layer-database" }],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            todos: [
                {
                    text: "Phase 4: burst window and per-conversation serialisation, proven from the ledger.",
                    priority: 1
                }
            ]
        }
    },
    {
        id: "koa-store",
        parent: "koa",
        title: "Message store",
        description:
            "Persons and their messages. Every read takes a person id and filters on it in the query itself, so no code path can return another person's rows. Inbound messages are unique by provider message id, which is what makes a replayed webhook a no-op; outbound messages are unique by idempotency key, which is what makes a retried reply unable to double-text.",
        sources: [
            "packages/koa/src/store.ts",
            "packages/koa/src/store.test.ts",
            "packages/core/src/phone.ts"
        ],
        relations: [{ type: "uses", to: "data-layer-database" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: true } }
    },
    {
        id: "koa-voice-notes",
        parent: "koa",
        title: "Voice notes and media",
        description:
            "An inbound with a media attachment keeps the provider URL and a durable copy of the bytes in Postgres, because provider media links expire after 30 days (D112). Audio is transcribed by the model named in settings and the transcript is stored on the message, so the agent reads it and a human can too. A failure at any step is recorded, and the message is never dropped.",
        sources: ["packages/koa/src/voice.ts"],
        relations: [
            { type: "uses", to: "koa-store" },
            { type: "uses", to: "koa-ledger" },
            { type: "uses", to: "data-layer-settings" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            controls: ["ai.model.transcription"],
            todos: [
                {
                    text: "Move media bytes from Postgres to object storage once a bucket is approved; provisioning is denied today.",
                    priority: 3
                },
                {
                    text: "Verify transcription against a real iMessage voice note; the provider's audio format is unconfirmed, and OpenRouter refuses formats outside wav, mp3, aiff, aac, ogg, flac, m4a, and pcm (a .caf note would be recorded as a transcription error).",
                    priority: 1
                }
            ],
            remarks: [
                "The transcription model returned invented text for one second of silence in a 2026-09-24 check, so a transcript is the model's reading, not ground truth."
            ]
        }
    },
    {
        id: "koa-agent",
        parent: "koa",
        title: "Agent turn",
        description:
            "One reply to one person: the system prompt from settings, the person's own history as context, and everything the person wrote wrapped as untrusted data behind a per-turn boundary they cannot guess. The model comes from settings, and tokens and cost go to the ledger around every call.",
        sources: [
            "packages/koa/src/agent.ts",
            "packages/koa/src/agent.test.ts",
            "packages/koa/src/models.ts"
        ],
        relations: [
            { type: "uses", to: "koa-store" },
            { type: "uses", to: "koa-ledger" },
            { type: "uses", to: "data-layer-settings" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            controls: ["koa.systemPrompt", "ai.model.koa"],
            todos: [
                {
                    text: "The whole history is sent every turn; phase 2 memory replaces this with retrieval and compaction.",
                    priority: 1
                },
                {
                    text: "The seeded system prompt is a functional placeholder until Round 10 (Q76, Q77) supplies the copy.",
                    priority: 1
                }
            ]
        }
    },
    {
        id: "koa-messenger",
        parent: "koa",
        title: "Messenger",
        description:
            "How a reply leaves the system. A real Sendblue adapter is constructed only when OUTBOUND_ENABLED and koa.sendEnabled are both true; otherwise no sender exists at all and a skip event says which switch was off. A mock adapter behind the same interface records to the ledger and prints, for local conversation.",
        sources: ["packages/koa/src/messenger.ts"],
        relations: [
            { type: "uses", to: "koa-ledger" },
            { type: "uses", to: "data-layer-settings" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            controls: ["koa.sendEnabled"],
            todos: [
                {
                    text: "Phase 3: count follow-ups beyond the free 24-hour window against Sendblue's daily cap.",
                    priority: 2
                },
                {
                    text: "Read receipts and a typing indicator are missing in his first live use (D145). Verify Sendblue's endpoints for both against its docs, then mark read on receipt and show typing while a turn runs.",
                    priority: 1
                }
            ]
        }
    },
    {
        id: "koa-webhook",
        parent: "koa",
        title: "Inbound pipeline and Sendblue webhook",
        description:
            "The stable URL configured in Sendblue, and the pipeline behind it. The request must carry the shared signing secret (503 when it is not configured, 401 when it does not match); a replayed message id is a no-op. The message and an inbound event are persisted before the 200, then the turn runs: the allowlist admits nobody when empty, media is saved and transcribed, the agent replies, and the messenger sends or records why not.",
        sources: [
            "apps/web/src/app/api/webhooks/sendblue/route.ts",
            "packages/koa/src/webhook.ts",
            "packages/koa/src/webhook.test.ts",
            "packages/koa/src/pipeline.ts",
            "packages/koa/src/pipeline.test.ts",
            "packages/koa/src/testing.ts"
        ],
        relations: [
            { type: "uses", to: "koa-store" },
            { type: "uses", to: "koa-voice-notes" },
            { type: "uses", to: "koa-agent" },
            { type: "uses", to: "koa-messenger" },
            { type: "uses", to: "koa-ledger" },
            { type: "uses", to: "platform-observability" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true },
            controls: ["koa.allowlist"],
            remarks: [
                "Verified locally under next start on 2026-09-24: 401 without or with a wrong header, 200 and persisted with the right one, replay a no-op, deferred turn recorded as skipped because OUTBOUND_ENABLED is off. Exercised by Sendblue itself on 2026-09-28: his first live conversation, replies in about 7 seconds.",
                "Absorbed the inert web-imessage-webhook node in plan 08 phase 1; that id is retired and not reused."
            ],
            todos: [
                {
                    text: "Phase 4: messages arriving during a running turn each get their own turn today; the burst window fixes that.",
                    priority: 1
                },
                {
                    text: "Group-thread messages and senders that are not E.164 are acknowledged and logged but not stored.",
                    priority: 3
                }
            ]
        }
    },
    {
        id: "koa-cli",
        parent: "koa",
        title: "Koa command line",
        description:
            "Drives a local conversation through the same pipeline with the mock messenger, so the loop can be exercised without spending a message, and prints a person's ledger. Output is plain text, readable on a phone.",
        sources: ["packages/koa/src/cli.ts"],
        relations: [
            { type: "uses", to: "koa-webhook" },
            { type: "uses", to: "koa-ledger" }
        ],
        status: "done",
        data: {
            quality: { logging: true, errorHandling: true, tests: false, security: true },
            remarks: [
                "Chat refuses every number until it is on koa.allowlist, exactly like the webhook; add a test number with pnpm run db settings set, and remove it after."
            ]
        }
    },
    {
        id: "koa-package",
        parent: "koa",
        title: "Koa package definition",
        description: "Manifest and TypeScript configuration for the Koa package.",
        sources: [
            "packages/koa/package.json",
            "packages/koa/tsconfig.json",
            "packages/koa/vitest.config.ts"
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "dashboard",
        title: "Operator dashboard",
        description:
            "Not built yet. The phone-first shell every operator surface renders in: email-code login restricted to an operator allowlist that admits nobody when empty, bottom navigation, a home screen of readiness, kill switches, and the day's KPIs, installable as a PWA. Plan 01.",
        relations: [
            { type: "uses", to: "data-layer" },
            { type: "uses", to: "platform-readiness" }
        ],
        status: "planned",
        data: {
            todos: [
                { text: "Better Auth with email OTP via Resend; allowlist tests.", priority: 1 },
                { text: "Shell, home screen, PWA manifest, verified at 390px.", priority: 1 }
            ]
        }
    },
    {
        id: "outreach",
        title: "Outreach bench",
        description:
            "Not built yet. Sources candidate profiles by scraping public, logged-out Instagram surfaces from seed accounts and the owner's following (D095), with paste-in as fallback and X through Zernio as a gated later mode; scores each against a rubric with written reasoning; drafts one conversation opener per qualified profile; queues approved sends for a one-tap manual send until Q65 closes; and records approvals, sends, and replies as funnel events so the daily KPI is a query. No automation ever logs into the owner's account. Plan 02.",
        relations: [{ type: "uses", to: "data-layer" }],
        status: "planned",
        data: {
            controls: [
                "outreach.seedHandles",
                "outreach.scoreThreshold",
                "outreach.dailyBudgetCents",
                "outreach.excludedHandles",
                "outreach.xSourcingEnabled",
                "outreach.scrapeDelayMs",
                "outreach.scrapeMaxPages",
                "outreach.autoSendEnabled",
                "ai.model.scoring",
                "ai.model.drafting"
            ],
            todos: [
                { text: "Tables, rubric and brief files.", priority: 1 },
                {
                    text: "Logged-out scraper over public sources with rate limits and honest partial results.",
                    priority: 1
                },
                {
                    text: "X client behind a switch, with cost estimate and budget refusal.",
                    priority: 3
                },
                {
                    text: "Scoring and drafting with structured output and injection tests.",
                    priority: 1
                },
                { text: "Send queue with copy-and-open manual mode.", priority: 1 },
                { text: "Non-interactive CLI for an agent to run from a chat.", priority: 1 },
                { text: "Dashboard control panel once the shell exists.", priority: 2 }
            ]
        }
    },
    {
        id: "truth",
        title: "Truth surface",
        description:
            "Not built yet. Reads and edits the knowledge files from the phone through commits to this repository, so the owner and every agent read the same source. Section-level editing of decisions and questions, an answer flow that turns a question into a decision in one commit, plan status toggles, and copy rules enforced on save. Plan 03.",
        relations: [{ type: "uses", to: "dashboard" }],
        status: "planned",
        data: {
            todos: [
                { text: "GitHub contents service with SHA-conditional writes.", priority: 2 },
                {
                    text: "Markdown section parser with a byte-identical round-trip test.",
                    priority: 2
                },
                { text: "Decisions, questions, compass, plans, and files views.", priority: 2 }
            ]
        }
    },
    {
        id: "payments",
        title: "Money rails",
        description:
            "Not built yet. Takes the full-ticket payment (D102): an interim e-transfer instruction recorded in settings while Stripe waits on incorporation (D097), then Autumn checkout per buyer, accredited financing once Stripe works, a signature-verified webhook that writes the paid event, and refund recording with the buyer's stated reason (D089). The floor tier is recorded but never surfaced in copy. Every charge sits behind two kill switches. Plan 05.",
        relations: [{ type: "uses", to: "data-layer" }],
        status: "planned",
        data: {
            controls: [
                "payments.interimInstruction",
                "payments.refundWindowDays",
                "outbound.payments"
            ],
            todos: [
                {
                    text: "Interim e-transfer instruction setting and manual reserved recording.",
                    priority: 1
                },
                { text: "Autumn client, webhook with replay protection, refunds.", priority: 2 }
            ]
        }
    },
    {
        id: "desk",
        title: "Sales desk",
        description:
            "Not built yet. Human-in-the-loop selling over the social channels: verified inbound Instagram messages, an agent-drafted reply from the locked offer and the thread, a one-line notification to the operator, and a phone screen where he edits and approves before anything sends. Instagram sends are refused outside Meta's 24-hour window. No autonomous reply exists. Koa's own iMessage thread closes in plan 08 with HITL holds; this desk is the social side. Plan 06.",
        relations: [
            { type: "uses", to: "dashboard" },
            { type: "uses", to: "outreach" }
        ],
        status: "planned",
        data: {
            controls: ["ai.model.advisor", "desk.burstWindowSeconds"],
            todos: [
                { text: "Instagram inbound reads and message storage.", priority: 1 },
                { text: "Advisor drafting with escalation flags and stale handling.", priority: 2 },
                { text: "Send behind both switches and the 24-hour window check.", priority: 2 }
            ]
        }
    },

    {
        id: "assets",
        title: "Offer assets",
        description:
            "Not built yet. The non-product things a buyer touches in the first week: the long-form video script, the onboarding run-sheet and weekly session template, the care package design and print files, and the personal numbered page. Koa itself is product and belongs to plan 08. Plan 07.",
        relations: [{ type: "uses", to: "web-visual-system" }],
        status: "planned",
        data: {
            todos: [
                {
                    text: "Video script, full and ninety-second cut, beat by beat with decision traces.",
                    priority: 1
                },
                {
                    text: "Onboarding run-sheet, weekly session template, first-week touchpoints.",
                    priority: 1
                },
                { text: "Care package print files and bill of materials (D090).", priority: 2 },
                {
                    text: "Personal page scaffold, filled after the first sale (D094).",
                    priority: 3
                }
            ]
        }
    },

    //  === Thought editor prototype ===

    {
        id: "thought-editor",
        title: "Thought editor prototype",
        description:
            "A Raycast-style, keyboard-first editor for thoughts, datasets, attributes, and schemas, installable as a desktop PWA (D144). Generated and disclosed as such; the long-term editor belongs to the hand-written core. Data lives in the browser's IndexedDB, so it has no server, no API routes, and no credentials. Three static pages share that data and one service worker: the classic editor at /, the grid editor at /grid (D176), and the markdown editor at /markdown (D384).",
        sources: [
            "apps/thought-editor/package.json",
            "apps/thought-editor/tsconfig.json",
            "apps/thought-editor/vite.config.ts",
            "apps/thought-editor/index.html",
            "apps/thought-editor/public/**",
            "apps/thought-editor/src/main.tsx",
            "apps/thought-editor/src/app.tsx"
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "thought-editor-local-store",
        parent: "thought-editor",
        title: "Local store",
        description:
            "The IndexedDB tables (thoughts with embedded attributes and an Added date since schema version 2, datasets, schemas), one live query that keeps every view current without refetching, the writes, the 25-thought demo seed, and the subtle pending-write indicator. Opening the app reads from disk, so there is never a loading skeleton.",
        sources: ["apps/thought-editor/src/data/**"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "thought-editor-keyboard",
        parent: "thought-editor",
        title: "Keyboard layer",
        description:
            "Shortcut matching and a stack of key layers, so exactly one surface (the active view, the action palette, or a confirmation) receives keys at a time. This is what lets Cmd-K, arrows, Tab, and Shift-arrow selection behave like Raycast. In the Apple shell the Control shortcuts also answer to Command and show as Command, while Cmd-X and Cmd-A keep Cut and Select All whenever those would act on a text field. On a touch-only device code never moves focus (the person taps a field to type), so menus do not summon or swap the iPhone keyboard.",
        sources: ["apps/thought-editor/src/keyboard/**"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: "n/a" } }
    },
    {
        id: "thought-editor-shell",
        parent: "thought-editor",
        title: "Window shell",
        description:
            "The Raycast-shaped frame every view renders into: search bar with its loading line, body, and the footer with status, primary action, and the Cmd-K action palette. Also the navigation stack (push and pop, parents keep their state; the stack and each view's cursor, selection, search, and scroll are saved to local storage and restored at boot, so a relaunch lands on the same screen), confirmations, toasts, and the visual system: a monochrome gray ramp stepped by lightness, one background for every panel, ch-based spacing, a drawn block caret in every engine, hairlines through one adjustable border token, no shadows. The footer shows the list count after the title; its actions are segments split by full-height hairlines. The frame pads itself by the iPhone's safe areas.",
        sources: [
            "apps/thought-editor/src/shell/**",
            "apps/thought-editor/src/ui/**",
            "apps/thought-editor/src/theme.css",
            "apps/thought-editor/src/observability/**"
        ],
        relations: [{ type: "uses", to: "thought-editor-keyboard" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: "n/a" } }
    },
    {
        id: "thought-editor-block-caret",
        parent: "thought-editor-shell",
        title: "Block caret",
        description:
            "A drawn block caret, one character cell wide, on every text field of the classic editor, so Safari and the Apple shell show the same block as Chrome (whose native block shape is Chromium-only). Mounted once, it follows the focused field, measures the caret with an off-screen mirror of the field's text, blinks (solid while typing, still under reduced motion), and steps aside for a range selection, an IME composition, or a blur, when the native caret returns. A browser check confirms its cell after typing, a wrap, and a line break.",
        sources: [
            "apps/thought-editor/src/ui/caret.tsx",
            "apps/thought-editor/src/ui/caret-math.ts",
            "apps/thought-editor/src/ui/caret-math.test.ts",
            "apps/thought-editor/src/ui/caret.check.mjs"
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: "n/a" } }
    },
    {
        id: "thought-editor-views",
        parent: "thought-editor",
        title: "Views",
        description:
            "The root command list, the thoughts list with its inspector pane and dataset filter, the thought form (alias, content, datasets, attributes with a schema each), the dataset picker, and the datasets list and form where schemas are defined. Text is the only schema type for now. Each pushed view carries a route, plain data from which it is rebuilt after a relaunch.",
        sources: ["apps/thought-editor/src/views/**"],
        relations: [
            { type: "uses", to: "thought-editor-local-store" },
            { type: "uses", to: "thought-editor-shell" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: "n/a" } }
    },

    {
        id: "thought-editor-markdown",
        parent: "thought-editor",
        title: "Markdown editor",
        description:
            "The new look, from the ground up (D384, D387): ten thoughts a page as lines of markdown at /markdown, in the marketing site's renderer styles copied unchanged, at one fixed size that never scrolls. Links under the list turn the page and put the actions in the list's place, and an optional inspector is divided as a markdown table is. The focus style, compact spacing, and the inspector switch from the keyboard or a config file. Escape closes what is open, then hides the Mac app. Viewing and copying only so far.",
        sources: ["apps/thought-editor/markdown.html", "apps/thought-editor/src/markdown/**"],
        relations: [
            { type: "uses", to: "thought-editor-local-store" },
            { type: "uses", to: "thought-editor-keyboard" }
        ],
        status: "in-progress",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: "n/a" },
            todos: [
                {
                    text: "His review of the look, then the search bar and the bottom bar.",
                    priority: 1
                }
            ]
        }
    },

    //  === Thought editor TUI ===

    {
        id: "thought-tui",
        title: "Thought editor TUI",
        description:
            "A terminal edition of the thought editor (D173, D174), the editor he leans toward prototyping first. OpenTUI with its React renderer on Bun; app-style keys with an always-focused search; a hot-reloaded settings file for visual experiments. An in-memory demo seeded with the web editor's thoughts; nothing is saved. Generated and disclosed as such.",
        sources: [
            "apps/thought-tui/package.json",
            "apps/thought-tui/tsconfig.json",
            "apps/thought-tui/README.md",
            "apps/thought-tui/tui.config.ts",
            "apps/thought-tui/src/main.tsx",
            "apps/thought-tui/src/app.tsx",
            "apps/thought-tui/src/observability/**"
        ],
        relations: [{ type: "uses", to: "thought-editor" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "thought-tui-config",
        parent: "thought-tui",
        title: "Live settings and theme",
        description:
            "Every visual setting with its default and validation, the settings file reloaded on save (a bad value is refused with a toast), and the colours: the D172 ramp in dark or light, or the terminal's own palette with a transparent ground, plus the sparse #ff8000 attention colour.",
        sources: ["apps/thought-tui/src/config/**"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "thought-tui-store",
        parent: "thought-tui",
        title: "In-memory store",
        description:
            "The web editor's model, seed, and search, copied unchanged, plus pure snapshot-to-snapshot writes and one React state holding the snapshot. Relaunching reseeds.",
        sources: ["apps/thought-tui/src/data/**"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "thought-tui-shell",
        parent: "thought-tui",
        title: "Terminal shell",
        description:
            "Key layers so exactly one surface owns the keyboard, the view stack, the frame (ALTERED bar with the account menu, always-focused search and view selector, clickable status bar with activity glyph and braille-animated toasts), the bottom-anchored action menu, the keyboard map, confirmations, overlays that close on an outside click, the list with selection boxes and drag, range, and gap selection, a native-feeling text field, and end-ellipsis row fitting.",
        sources: ["apps/thought-tui/src/shell/**", "apps/thought-tui/src/ui/**"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: "n/a" } }
    },
    {
        id: "thought-tui-views",
        parent: "thought-tui",
        title: "Views",
        description:
            "The thoughts list with its uniform attribute inspector and view picker, the app-style thought form (alias, content, typed datasets with suggestions and background validation, attributes from the datasets with validation errors), the dataset picker, and the datasets list.",
        sources: ["apps/thought-tui/src/views/**"],
        relations: [
            { type: "uses", to: "thought-tui-store" },
            { type: "uses", to: "thought-tui-shell" },
            { type: "uses", to: "thought-tui-config" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: "n/a" } }
    },

    //  === Web grid editor ===

    {
        id: "web-grid",
        title: "Web grid editor",
        description:
            "The TUI's round 2 screens, density, and keys ported to the web on a strict character grid (D176), at /grid in the thought editor app, over the same IndexedDB data as the classic editor at /. Geist Mono Medium 12px; every cell is whole pixels, so Chrome and Safari draw the same layout. The DOM still does text, input, selection, and accessibility. Generated and disclosed as such.",
        sources: [
            "apps/thought-editor/grid.html",
            "apps/thought-editor/vercel.json",
            "apps/thought-editor/src/grid/README.md",
            "apps/thought-editor/src/grid/main.tsx",
            "apps/thought-editor/src/grid/app.tsx",
            "apps/thought-editor/src/grid/config/**",
            "apps/thought-editor/src/grid/shell/**",
            "apps/thought-editor/src/grid/demo/**",
            "apps/thought-editor/src/grid/parity/**",
            ".github/workflows/grid-parity.yml"
        ],
        relations: [{ type: "uses", to: "thought-editor-local-store" }],
        status: "done",
        data: {
            quality: { logging: true, errorHandling: true, tests: true, security: true }
        }
    },
    {
        id: "web-grid-primitives",
        parent: "web-grid",
        title: "Grid primitives",
        description:
            "A closed set of primitives mirroring OpenTUI's box, text, span, strong, scrollbox, input, and textarea, in cell and row units, with theme tokens as the only colours. Borders take one cell and join cleanly; characters the font lacks are pinned to their cells; scrolling moves by whole rows; inputs draw a blinking block caret that matches in every engine. Views cannot style anything else.",
        sources: ["apps/thought-editor/src/grid/ui/**"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "web-grid-views",
        parent: "web-grid",
        title: "Grid views",
        description:
            "The TUI's views on the grid: the thoughts list with selection boxes and drag, range, and gap selection, its uniform inspector with Created, Modified, and Added, the view picker, the app-style thought form with dataset suggestions and validation, the dataset picker, and the datasets list.",
        sources: ["apps/thought-editor/src/grid/views/**"],
        relations: [
            { type: "uses", to: "web-grid-primitives" },
            { type: "uses", to: "thought-editor-local-store" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },

    //  === iPhone editor prototype ===

    {
        id: "ios-editor",
        title: "iPhone editor prototype",
        description:
            "A native Swift and SwiftUI editor for thoughts, datasets, schemas, versions, and agent proposals, in the Koa page's brutalist monochrome style, built for one hand instead of a keyboard (D157). Local-first with a simulated network; generated and disclosed as such.",
        sources: [
            "apps/ios/project.yml",
            "apps/ios/README.md",
            "apps/ios/Altered/App/**",
            "apps/ios/Altered/Resources/**",
            ".github/workflows/ios.yml"
        ],
        relations: [{ type: "supersedes", to: "thought-editor" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "ios-editor-core",
        parent: "ios-editor",
        title: "Core model and sync engine",
        description:
            "The Swift package under the app: thoughts, datasets with default-closed fields, relations, revisions with authorship, proposals, saved views, the search language, a word diff, and an optimistic store that replays an outbox over confirmed state so overlapping changes compose and rejected ones roll back. No UI, so it tests on Linux.",
        sources: ["apps/ios/AlteredCore/**"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "ios-editor-shell",
        parent: "ios-editor",
        title: "Design system and shell",
        description:
            "Tokens and type from one text size, the flat press style and haptics, the keyboard layer (search that rides on the keyboard over a tab bar that stays, a text view that keeps its caret visible), five kept-alive tab stacks with instant navigation and the swipe back restored, toasts, and the thumb-anchored action panel.",
        sources: ["apps/ios/Altered/Design/**", "apps/ios/Altered/Shell/**"],
        relations: [{ type: "uses", to: "ios-editor-core" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "ios-editor-screens",
        parent: "ios-editor",
        title: "Screens",
        description:
            "Thoughts (list, markdown detail, composer, fields form, history and diff, link picker), Sets (grid, dataset page, dataset and field forms), Views (list, grid, and board layouts rendered from stored definitions), Review (proposals, drafts, incomplete, unvalidated), and Sys (network simulation, display, outbox, log, export, reset).",
        sources: [
            "apps/ios/Altered/Thoughts/**",
            "apps/ios/Altered/Sets/**",
            "apps/ios/Altered/Views/**",
            "apps/ios/Altered/Review/**",
            "apps/ios/Altered/Sys/**"
        ],
        relations: [
            { type: "uses", to: "ios-editor-core" },
            { type: "uses", to: "ios-editor-shell" }
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "ios-editor-tests",
        parent: "ios-editor",
        title: "App and UI tests",
        description:
            "Unit tests for the app model, router, and keyboard maths, and UI tests on the Simulator that drive every flow and measure the keyboard layout: the search bar sits on the keyboard, the tab bar stays, the composer's toolbar and caret stay visible. Screenshots are kept as CI artifacts.",
        sources: ["apps/ios/AlteredTests/**", "apps/ios/AlteredUITests/**"],
        relations: [
            { type: "verifies", to: "ios-editor-shell" },
            { type: "verifies", to: "ios-editor-screens" }
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: "n/a" } }
    },

    //  === Native Ergonomics ===

    {
        id: "native-ergonomics",
        title: "Native Ergonomics (iPhone)",
        description:
            "A separate native iPhone test UI for thoughts and datasets, built ergonomics first from stock SwiftUI and iOS 26 Liquid Glass: Notes crossed with a database editor, operable near desktop speed (D198). Its own local SwiftData store seeded with the web editor's demo library; no network. Generated and disclosed as such.",
        sources: [
            "apps/native/project.yml",
            "apps/native/.gitignore",
            "apps/native/README.md",
            "apps/native/NativeErgonomics/App/**",
            "apps/native/NativeErgonomics/Resources/**",
            "apps/native/NativeErgonomics/Shared/**",
            ".github/workflows/native.yml"
        ],
        relations: [{ type: "uses", to: "native-ergonomics-model" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "native-ergonomics-model",
        parent: "native-ergonomics",
        title: "Model, seed, and rules",
        description:
            "The SwiftData model ported from the web editor (thoughts with alias, content, datasets, embedded attributes, and created, modified, and added dates; datasets with text fields), its seed, and the pure rules: derived row and search fields, every-word search, previous and next order, attribute validation, and field detaching.",
        sources: ["apps/native/NativeErgonomics/Model/**"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "native-ergonomics-thoughts",
        parent: "native-ergonomics",
        title: "Thoughts list",
        description:
            "Finger-wide Notes-style rows with search and dataset tokens, a sort menu, a dataset filter, swipe actions, long-press menus with previews that act on a whole selection, multi-select with a bulk glass bar, and compose that opens a new thought with the keyboard up.",
        sources: ["apps/native/NativeErgonomics/Thoughts/**"],
        relations: [{ type: "uses", to: "native-ergonomics-model" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "native-ergonomics-editor",
        parent: "native-ergonomics",
        title: "Thought editor",
        description:
            "SwiftUI's own TextEditor, autosaved as you type, with interactive keyboard dismissal and a keyboard bar for previous and next thought, datasets, details, and hiding the keyboard; a half-height details sheet for alias, datasets, fields, and attributes. Empty thoughts are discarded on leave.",
        sources: ["apps/native/NativeErgonomics/Editor/**"],
        relations: [{ type: "uses", to: "native-ergonomics-model" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "native-ergonomics-datasets",
        parent: "native-ergonomics",
        title: "Datasets tab",
        description:
            "Datasets with thought counts; tap for a dataset's thoughts, and create, rename, or delete with confirmation. Deleting keeps the thoughts and turns their field values into plain attributes.",
        sources: ["apps/native/NativeErgonomics/Datasets/**"],
        relations: [{ type: "uses", to: "native-ergonomics-thoughts" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "native-ergonomics-tests",
        parent: "native-ergonomics",
        title: "Unit and UI tests",
        description:
            "Swift Testing suites for the rules, seed integrity, search, previous and next order, empty-thought discard, validation, undo, and dataset changes against an in-memory store, plus a Simulator UI test that composes a thought, types, goes back, and finds it.",
        sources: ["apps/native/NativeErgonomicsTests/**", "apps/native/NativeErgonomicsUITests/**"],
        relations: [
            { type: "verifies", to: "native-ergonomics-model" },
            { type: "verifies", to: "native-ergonomics-editor" }
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: true, security: "n/a" } }
    },

    //  === Apple shell ===

    {
        id: "apple-shell",
        title: "Apple shell for Mac and iPhone",
        description:
            "ALTERED (Generated), a native app on the Mac and the iPhone: one SwiftUI multiplatform target with one web view on the hosted thought editor, so every deploy is the update and Cmd-N, Cmd-T, and Cmd-W reach the editor instead of a browser (D175). As thin as it can be: no bridge, no plugins, no bundled build. Generated and disclosed as such.",
        sources: [
            "apps/shell/project.yml",
            "apps/shell/.gitignore",
            "apps/shell/README.md",
            "apps/shell/Shell/App.swift",
            "apps/shell/Shell/Config.swift",
            "apps/shell/Shell/WebView.swift",
            "apps/shell/Shell/Resources/**",
            ".github/workflows/shell.yml"
        ],
        relations: [{ type: "uses", to: "thought-editor" }],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "apple-shell-ios",
        parent: "apple-shell",
        title: "iPhone shell",
        description:
            "The web view full screen under the safe areas with the page handling the insets, no root bounce, the production host as the only app-bound domain so the editor's service worker runs and cold opens come from cache, and links that leave it opening in Safari.",
        sources: ["apps/shell/Shell/*_iOS.swift"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "apple-shell-macos",
        parent: "apple-shell",
        title: "Mac shell",
        description:
            "A window with no title bar: the stoplights sit in a thin #101010 strip that drags the window, the web view fills the rest, and closing the window keeps the app warm so the Dock reopens the same page. The menus are stripped to Quit, Hide, Minimize, and the Edit commands, so the other Cmd keys reach the editor. The web view draws no background of its own, so a launch shows #101010 until the page paints, never a white flash.",
        sources: [
            "apps/shell/Shell/WebView_macOS.swift",
            "apps/shell/Shell/Window_macOS.swift",
            "apps/shell/Shell/Mac.entitlements",
            "apps/shell/Tools/keylog.html"
        ],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "apple-shell-summon",
        parent: "apple-shell-macos",
        title: "Summon with Option-Space",
        description:
            "Option-Space from any app brings the editor to the front ready for keys, and pressed again hides it and returns the keyboard to the app that had it, like Raycast (D384). Works while the app runs, window closed or not, with no Accessibility permission. Escape in the markdown editor hides it too, through the app's one bridge message.",
        sources: ["apps/shell/Shell/Summon_macOS.swift"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "apple-shell-install",
        parent: "apple-shell-macos",
        title: "Build and install command",
        description:
            "`pnpm shell` builds the Mac app, replaces the copy in Applications (only if that copy is this app), and opens it as ALTERED (Generated) on this repository's own editor, served with live reload until stopped.",
        sources: ["apps/shell/Tools/app.mjs", "apps/shell/Tools/run.mjs"],
        status: "done",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "apple-shell-menu-bar",
        parent: "apple-shell-macos",
        title: "Menu bar strip",
        description:
            "Prototype (D346). A square and up to 24 monospaced characters as one Mac menu bar item, static or a marquee that scrolls smoothly or one character at a time, with a configurable speed, pause, and separator. Text over the width ends in an ellipsis only in static mode, after a warning. It shrinks to shorter text, follows the menu bar's colour, remembers its state, and opens the window on a click. Controlled by `pnpm menubar` through a URL that only Debug builds accept; the app takes one whole, checked document, the shape a server or the web app would send later.",
        sources: ["apps/shell/Shell/MenuBar*_macOS.swift", "apps/shell/Tools/menubar.mjs"],
        status: "in-progress",
        data: { quality: { logging: true, errorHandling: true, tests: false, security: true } }
    },

    //  === Lab ===

    {
        id: "lab",
        title: "Lab server",
        description:
            "A small Hono server for prototyping features end to end, Koa-style: each feature mounts its own routes and CLI commands, and keeps its state in Upstash Redis. Live at generated-lab.vercel.app on the Generated Computer team, deployed from the CLI; runs locally with `pnpm lab:dev`.",
        sources: [
            ".vercelignore",
            "apps/lab/package.json",
            "apps/lab/tsconfig.json",
            "apps/lab/.gitignore",
            "apps/lab/.env.example",
            "apps/lab/README.md",
            "apps/lab/src/index.ts",
            "apps/lab/src/serve.ts",
            "apps/lab/src/env.ts",
            "apps/lab/src/log.ts",
            "apps/lab/src/redis.ts",
            "apps/lab/src/cli.ts"
        ],
        status: "in-progress",
        data: { quality: { logging: true, errorHandling: true, tests: "n/a", security: true } }
    },
    {
        id: "lab-wake-call",
        parent: "lab",
        title: "Wake call",
        description:
            "Prototype (D376). A phone call that gets him out of bed: ElevenLabs listens and speaks over his Twilio number, and every turn of the conversation is our own AI SDK agent loop. Scheduled once or daily from the CLI.",
        status: "in-progress",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: true } }
    },
    {
        id: "lab-wake-call-config",
        parent: "lab-wake-call",
        title: "Config in Redis",
        description:
            "Model, time zone, persona, private context, voice, speech model, and opening line, stored in Redis so a deployed server picks up a change on the next call. Also records the ElevenLabs resources created, pending calls, delivery claims, and the wake log.",
        sources: ["apps/lab/src/wake-call/store.ts"],
        status: "in-progress",
        data: {
            quality: { logging: "n/a", errorHandling: true, tests: false, security: true },
            controls: [
                "llmModel",
                "reasoning",
                "briefModel",
                "researchModel",
                "maxAttempts",
                "maxMinutes",
                "koaPersona",
                "timeZone",
                "persona",
                "context",
                "voiceId",
                "koaVoiceId",
                "letterPath",
                "letterAudioPath",
                "ttsModel",
                "firstMessage"
            ]
        }
    },
    {
        id: "lab-wake-call-conversation",
        parent: "lab-wake-call",
        title: "Conversation loop",
        description:
            "The custom LLM endpoint ElevenLabs calls each turn: a bearer-checked OpenAI-compatible route that runs a ToolLoopAgent (Sonnet 5 without thinking, through OpenRouter; configurable) with the caller persona, and streams speech-ready text back. Before dialing, a summary of the private knowledge base (cached by commit) and a fresh brief give each call its own opener and angles. Two modes share it: the morning call, and Koa, an open assistant. Tools: confirm he is up, search the knowledge base in the background and speak the answer as soon as it lands, schedule a call for a time he names, and end the call. Both talk in plain, everyday words. It only talks on calls this server placed or answered. His letter is texted to him as a page, a signed link that expires, and played as a recording when he is ready. Each call is remembered: its words as it happens, then a summary once it ends, so the next call carries on from it without waiting for the knowledge base. A CLI command copies finished calls, word for word, into the private knowledge base; the voice agent itself cannot write there.",
        sources: [
            "apps/lab/src/wake-call/agent.ts",
            "apps/lab/src/wake-call/session.ts",
            "apps/lab/src/wake-call/session.test.ts",
            "apps/lab/src/wake-call/research.ts",
            "apps/lab/scripts/rehearse.mjs",
            "apps/lab/src/wake-call/brief.ts",
            "apps/lab/src/wake-call/knowledge.ts",
            "apps/lab/src/wake-call/knowledge.test.ts",
            "apps/lab/src/wake-call/persona.ts",
            "apps/lab/src/wake-call/memory.ts",
            "apps/lab/src/wake-call/letter.ts",
            "apps/lab/src/wake-call/letter-config.ts",
            "apps/lab/src/wake-call/letter-page.ts",
            "apps/lab/src/wake-call/letter.test.ts",
            "apps/lab/src/wake-call/alarms.ts",
            "apps/lab/src/wake-call/alarms.test.ts",
            "apps/lab/src/wake-call/memory.test.ts",
            "apps/lab/src/wake-call/transcripts.ts",
            "apps/lab/src/wake-call/transcripts.test.ts",
            "apps/lab/src/wake-call/openai-compat.ts",
            "apps/lab/src/wake-call/turn.ts",
            "apps/lab/src/wake-call/turn.test.ts",
            "apps/lab/src/wake-call/openai-compat.test.ts",
            "apps/lab/src/wake-call/routes.ts"
        ],
        relations: [
            { type: "uses", to: "lab-wake-call-config" },
            { type: "uses", to: "lab-wake-call-scheduling" }
        ],
        status: "in-progress",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: true } }
    },
    {
        id: "lab-wake-call-scheduling",
        parent: "lab-wake-call",
        title: "Dialing and scheduling",
        description:
            "Places the call on Twilio, only ever to the operator's own number, joins it to ElevenLabs when he picks up, and schedules it with QStash: once at a time read in his zone, or daily on a UTC cron. The dial route verifies QStash signatures and never rings twice for one delivery. Twilio reports when a machine answers, which is hung up on, and when a call ends, so a morning call rings straight back until he is up, up to fifteen times, with a check every minute as the safety net. When he rings the number, Koa answers; other numbers are declined. When the voice agent leaves the line, Twilio asks the server what next: the recording of his letter, or the end of the call. In Koa mode he can list, book, and cancel calls by phone. Every Twilio request is signature-checked.",
        sources: [
            "apps/lab/src/wake-call/calls.ts",
            "apps/lab/src/wake-call/twilio.ts",
            "apps/lab/src/wake-call/elevenlabs.ts",
            "apps/lab/src/wake-call/time.ts",
            "apps/lab/src/wake-call/time.test.ts"
        ],
        relations: [{ type: "uses", to: "lab-wake-call-config" }],
        status: "in-progress",
        data: { quality: { logging: true, errorHandling: true, tests: true, security: true } }
    },

    //  === Zed theme ===

    {
        id: "zed-theme",
        title: "ALTERED theme for Zed",
        description:
            "ALTERED Light, Dark, Darker, and Darkest for the Zed editor (D388 to D391), in pure grays from the thought editor grid and the marketing site: one surface, quiet syntax, function and type names that stand out, and no hue even for git changes. All four are one set of steps placed between different ends, and none needs a setting. `pnpm zed` builds both and installs them on this Mac.",
        sources: [
            "packages/zed-theme/package.json",
            "packages/zed-theme/tsconfig.json",
            "packages/zed-theme/README.md",
            "packages/zed-theme/DESIGN.md",
            "packages/zed-theme/src/tones.ts",
            "packages/zed-theme/src/theme.ts",
            "packages/zed-theme/src/cli.ts",
            "packages/zed-theme/themes/altered.json"
        ],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: true, security: "n/a" } }
    },
    {
        id: "zed-theme-coverage",
        parent: "zed-theme",
        title: "No stock colors, nothing unreadable",
        description:
            "The list of every color Zed reads, which the theme is typed against, so a color left to Zed's defaults fails the type check. Tests hold the rest: no hue, no background tone near a text tone, diffs that step up, uses quieter than definitions where Zed can tell them apart, each theme starting and ending where asked, bold only where meant, plain, changed, new, deleted, and ignored files told apart, and the built file in step with its source.",
        sources: ["packages/zed-theme/src/zed-keys.ts", "packages/zed-theme/src/theme.test.ts"],
        relations: [{ type: "verifies", to: "zed-theme" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "zed-theme-reference",
        parent: "zed-theme",
        title: "Comparing theme versions",
        description:
            "A script that builds the same throwaway project every time, with every git status, a conflict, errors, and a sample per language, and the steps to capture three fixed views of it, so versions compare side by side without storing images. Also keeps the list of colors nobody has seen on screen yet.",
        sources: ["packages/zed-theme/reference/**"],
        relations: [{ type: "verifies", to: "zed-theme" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: "n/a", security: "n/a" } }
    },

    //  === Tooling ===

    {
        id: "tooling",
        title: "Development tooling",
        description:
            "The workspace itself and the commands that keep it honest. These are features for whoever is developing, human or agent.",
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "tooling-workspace",
        parent: "tooling",
        title: "Workspace and build graph",
        description:
            "pnpm workspaces with a pinned dependency catalogue, the Turborepo task graph, and the shared TypeScript configuration. Versions are pinned exactly, because a moving release candidate is only acceptable under a lock.",
        sources: ["package.json", "pnpm-workspace.yaml", "turbo.json", "tsconfig.base.json"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "tooling-code-style",
        parent: "tooling",
        title: "Formatting and linting",
        description:
            "Biome as the single formatter and linter. Console usage is an error, so logging goes through the observability layer rather than appearing ad hoc. The workspace editor settings make Biome the format-on-save formatter and switch Prettier off, so a local editor cannot reformat against the repo's rules.",
        sources: ["biome.json", ".vscode/*.json"],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: "n/a", tests: "n/a", security: "n/a" } }
    },
    {
        id: "tooling-verification",
        parent: "tooling",
        title: "Verification commands",
        description:
            "`pnpm check` runs types, style, the Vitest suites, and the feature graph together. It is the gate an agent runs before merging, and the reason a drifted graph cannot reach main.",
        sources: ["package.json"],
        relations: [{ type: "uses", to: "feature-graph-cli" }],
        status: "done",
        data: {
            quality: { logging: "n/a", errorHandling: true, tests: "n/a", security: "n/a" }
        }
    },
    {
        id: "tooling-continuous-integration",
        parent: "tooling",
        title: "Continuous integration",
        description:
            "Runs the same verification and build on every push that an agent runs locally, so a drifted graph or a broken type cannot reach main even if a session skips its end-of-turn pass. Bun is installed for the TUI's tests.",
        sources: [".github/workflows/check.yml"],
        relations: [{ type: "verifies", to: "tooling-verification" }],
        status: "done",
        data: { quality: { logging: "n/a", errorHandling: true, tests: false, security: "n/a" } }
    }
])

export { nodes }
