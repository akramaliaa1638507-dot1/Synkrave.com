# Synkrave Project Brief

Synkrave upgrade: 16 phases, 7 to 22. Current: phase 12 mobile parts B1 and B2 delivered 2026-12-16, CI pending. All backend phases delivered, phases 21 and 22 delivered 2026-12-11. All non-UI phases are done; nothing is pending until the owner reports results or asks for a UI phase. Launch steps: docs/LAUNCH-CHECKLIST.md. Customers and money: docs/LAUNCH-PLAN.md. UI phases 12 (mobile part), 13 and 20 postponed by the owner (rule 19). (phases 11, 14, 15, 16, 17, 18 and 19 delivered; the UI phases 12, 13 and 20 are postponed by the owner; phase 8 numbers still pending the owner's run, so all limits are placeholders). Brief rewritten 2026-12-05, scope updated 2026-12-05 (owner added complete agents and automations).

## LAUNCH PLAN (added 2027-01-02, phase 43). This is the current work list.

"next" or "start" means: do the first phase below that is not [Done], and only that one.
Where older text in this file or in ROADMAP.md says nothing is pending, this section wins.
Source: a partial review (pricing, payment, build cost limits, landing and legal pages). Read only, nothing was run.

### Findings
1. Build cost cap is one value (1.50 USD) for every model. One Fable 5.2 call is reserved at over 0.64 USD worst case, so builds may stop midway (Elite default, possibly Pro on Opus). Estimate, not tested. A failed build is refunded to the customer, the owner still pays Anthropic.
2. Landing page, page title, search description and JSON-LD sell blueprints only. The FAQ says it is not a finished product. Builds are not mentioned.
3. /pricing says paid plans differ only in credits. Not true: Fable is Pro and above, Haiku is Free and Starter.
4. Elite margin is 1.6 for blueprint edits but 2 for builds.
5. LAUNCH-CHECKLIST.md misses 2026-12-30_plan_change.sql and 2026-12-31_passkeys.sql. Owner confirmed on 2027-01-02 that both are applied in production Neon (screenshots).
6. sitemap.ts misses /pricing and /refunds.
7. No real build has been tried end to end.
8. Not reviewed yet: mobile app store rules (payments), dependency security, most of the code.

### Phase 44 [Done, CI pending]: build money and limits
Cap per model (Sonnet 1.50, Opus 2.50, Fable 4.00 USD, guesses), reservation and /build/pricing follow it, Elite margin 1.6 for builds, checklist SQL files.

### Phase 45 [Done, CI pending]: public pages
Landing, title, description, pricing page, sitemap. Text only. The build claims are true only while MODE_A_ENABLED is on.

### Phase 46 [Done as far as possible]: review
Read: owner checks on build job, spec and edit reads (no gap seen in the parts read).
Found (handled in phase 47): the mobile app opens Paddle checkout in app/plans.tsx. App stores generally require their own billing for digital goods, with regional exceptions. Blocks a store release, not the web launch.
Not possible here: running a dependency audit (no network), full code review.

### Phase 47 [Done, CI pending]: mobile store billing
The phone apps show plans but no buy or upgrade buttons and no link to pay elsewhere. Reversible: CAN_BUY_HERE in mobile-app/app/plans.tsx. In-app store billing is a later decision of the owner.
Also checked: /admin routes sit behind requireRole("admin"). ci.yml already has an advisory dependency audit; read its result in phase 48.

### Phase 47b [Done, CI pending]: chat fix limits
Fix cap per model: Sonnet 0.25, Opus 0.50, Fable 1.00 USD (guesses). Missed in phase 44.

### Phase 47c [Done, CI pending]: Fable removed, second review pass
Owner decision 2027-01-02: Claude Fable 5.2 is removed from the product; add a better Fable later if wanted. Elite and Enterprise default to Opus 5.6. Older findings about Fable no longer apply.
Read again: Paddle billing sync, credit reserve and settle, password reset. Not read: most of the rest.
Open, low: a Paddle refund removes unused credits but does not cancel the subscription (do it by hand in Paddle). Forgot password answers slower for existing accounts.

### Phase 47d [Done, CI pending]: owner's screen fixes
Landing header on phones. Account screen fills the display, Cancel plan beside Manage plan (new GET /api/billing/subscription and POST /api/billing/cancel), delete warning only in the pop up. Web and mobile.
Phase 48 must also try Cancel plan in the sandbox and look at both screens on a phone.

## AGENT AND AUTOMATION PLAN (owner, 2027-01-03). Launch waits for this. Replaces the old phases 48 and 49.

Owner's goal: a customer who pays must get an agent or automation that really does the work. Launch is delayed until then.
Honest limit: no system can do "any task". Each phase adds named abilities; anything unsupported must be said BEFORE credits are spent.

What the code does today (read, not run):
- Agent: one chat agent, up to 8 tools, sample data, outside actions are demo only, no schedule, no team. Default model in agent-runtime.ts is claude-sonnet-5-5.
- Automation: webhook, schedule or event triggers; connectors https, Slack, Discord, email (Resend); other services are skipped; dry run until AUTOMATION_LIVE=1. No retries or run history found in the runtime.
- Vercel Hobby runs a cron at most once a day, so frequent schedules need the customer on a paid plan. Verify before writing any promise.

### Phase 48 [Done, CI pending]: no wasted money
Before a build starts, show in plain words what will work, what will be demo only and what is not supported, and ask to confirm. Web and mobile. Update the generated agent's default model after checking the current model list.
### Phase 49 [Done, CI pending]: real agent tools
https, Slack, Discord and email tools with the customer's own keys, dry run by default, allowed hosts, same safety rules as automation.
### Phase 50 [Done partly, CI pending]: agent that works on its own
Done: one daily task, result sent to the owner. Not done: approval before sending and run history, they need a database in the customer project (owner decides later).
### Phase 51 [Done, CI pending]: agent team
One chief and up to 3 workers, hard limits on rounds and cost, cost shown to the customer.
### Phase 52 [Done, CI pending]: automation abilities
AI step, and the most needed extra connectors (owner picks, for example Google Sheets, Telegram, WhatsApp). Check each service's current rules first.
### Phase 53 [Done, CI pending]: automation reliability
Retries, no double runs, run history, failure alert.
### Phase 54 [Pending]: try it inside Synkrave
Agent test chat and automation dry run screens, web and mobile (owner asked, rule 19 lifted for these two).
### Phase 55 [Pending]: one full real test (owner, assistant guides)
Everything listed in the old phase 48 test, plus for agent and automation: build, npm run build, deploy, one real outside action each, cost of each. Fix what breaks (55b, 55c).
### Phase 56 [Pending]: go live
LAUNCH-CHECKLIST.md section 3. Paddle approval can be requested earlier, in parallel.

### After launch, only when the owner asks (rule 19)
Live preview (needs Vercel Pro), agent test chat screen, automation dry-run screen, final build screens.

## How the owner uses this (read first)

The owner uploads the latest project ZIP and writes only "next" or "brief dekho".
The assistant reads THIS file, does the next pending phase, and nothing else. The owner must never need to re-explain.
Verify against the ZIP, not against a chat summary.

## What Synkrave is

Today (Mode B, must not change): a text prompt becomes a structured blueprint for websites, websites plus apps,
mobile apps, web platforms, AI agents and AI automations. People edit it by chat, check and fix it, export it
(docs, ZIP, GitHub, Bitbucket) and preview website blueprints on their own Vercel. It does NOT generate source code today.

Target (Mode A, default, built behind a flag): the user describes a product (text, voice or reference images).
Synkrave quietly makes a SHORT build spec (pages or screens, data types, key features; not the full blueprint),
then builds working code, shows a live preview, allows chat fixes, and exports or deploys. This covers four product types: websites, mobile apps, AI agents and AI automations (agents and automations are real generated projects, not only blueprints).

## Two things with similar names (never mix them in documents, code or chat)

1. **Synkrave Mobile App**: the folder `mobile-app/` in this repo. Synkrave's own Expo app, a client of the Synkrave backend.
2. **Generated projects** (generated web project, generated Expo app, generated agent project, generated automation project): the code Synkrave will produce FOR CUSTOMERS in Mode A.
   It is never stored in this repo's folders. It lives in the database file set, in the customer's ZIP, or in the customer's GitHub.

## Folders

- `backend/` Express 5 API on Vercel (Neon Postgres, Drizzle, Inngest, Anthropic SDK, Lemon Squeezy, Sentry). Project: synkrave-backend-engine.
- `web-frontend/` Next.js 16 website (Tailwind 4, TanStack Query, Zustand). Live at www.synkrave.com (Vercel project synkrave-web).
- `mobile-app/` Synkrave Mobile App (Expo, React Native). Kept on purpose.
- `.github/workflows/` backend-tests, web-tests, mobile-tests.
- New Mode A backend code goes in new folders and files (proposal: `backend/src/codegen/`), not into existing files unless a phase plan lists them.

## Owner rules (all old rules kept unless marked CHANGED)

1. Reply to the owner in Urdu (Nastaliq script), very simple words, short, numbered. He dictates by voice, so expect typos
   and mixed Hindi, Urdu and English. If he says he did not understand, explain again more simply, do not repeat.
2. Code, file contents and commit messages in English. No em dashes anywhere.
3. CHANGED: the old "never create files until he says start" is lifted for the first docs reply only. From now on one phase per "next".
   Mockups: see rule 18. A mockup is shown in a separate reply (no code, no ZIP) before the owner writes "next" for the code of that phase.
4. Say the verification level of every deliverable: ran, typechecked, or read only. The assistant's sandbox has no internet and
   cannot install or run the project, so never claim anything works unless it really ran. CI results the owner sends count as "ran in CI".
5. CHANGED: every reply says which phase it belongs to. Every ZIP carries the real number of the phase it delivers: Synkrave_phase7.zip for phase 7, Synkrave_phase8.zip for phase 8, and so on. Never a letter like N. The reply says in one line what the ZIP is.
6. CHANGED: DELIVERY. One phase is delivered once, complete, as the owner's FULL project ZIP with all changes applied
   (same top folder, every file), named with the real phase number (for example `Synkrave_phase8.zip`). NO separate MANIFEST file (owner, 2026-12-07: it confused him and was never needed). The changed files are listed in `docs/LATEST-PHASE.md` (inside the project) and in chat. Files are always COMPLETE files, never snippets.
   Never print long code in chat. Never delete or overwrite earlier ZIPs. Never put package-lock.json changes in a ZIP.
7. CHANGED: one commit per phase (Vercel Hobby limit: 100 deploys per day, still true).
8. The owner works from a phone. He uploads ZIPs with `repo-update` in Termux (it commits and pushes). It SKIPS every package-lock.json,
   so a lockfile change needs a git push from ~/Universal-Repo-Updater/repos/Synkrave.com or the GitHub web upload.
   Give exact commands to copy, one block at a time. Same path replaces the file. Never delete then re-upload.
9. Branch: all work stays on `next-migration` (decided in phase 7, nothing changes for the owner). `main` already equals `next-migration` and runs production, so `main` is not touched by new phases until the owner says so. New features stay flag-off.
10. Challenge ideas before agreeing. One question at a time (at the end of the reply). Never guess Vercel or Neon settings.
11. File size: if a file passes 200 to 250 lines, split only if safe (no circular imports), otherwise say so.
12. Web lint rules: no component chosen into a variable (use switch), no setState in effect, no apostrophes in JSX.
13. CHANGED: history is per PHASE. `docs/LATEST-PHASE.md` always holds the report of the newest finished phase only.
    When the next phase is delivered, move the previous report to `docs/history/` with the real number, for example `phase-7-report.md`. Never delete anything from history.
    Do not open history unless debugging.
14. NEW: do not invent numbers, prices or provider facts. Mark every guess as a guess. Verify provider prices, limits and terms before relying on them.
15. NEW: every phase report has four parts: built, tested, NOT tested, open problems. It ends with the real numbers, for example "Phase 7 complete. Write next for phase 8."
17. NEW (owner, 2026-12-06): PARITY RULE. Synkrave's own web app (`web-frontend/`) and Synkrave Mobile App (`mobile-app/`) are changed TOGETHER, in the SAME phase. A screen or feature that appears in the web app in a phase also appears in the mobile app in that phase, built the mobile way (React Native, Expo Router, same backend). Never web in one phase and mobile in a later phase.
    Order: backend first (phases 9 and 10), then every phase with a screen does web and mobile side by side. If a feature truly cannot exist on one of them, the phase plan says so BEFORE starting and the owner decides.
    This is about Synkrave's own two apps. The generated Next.js and Expo projects for customers follow their own phases (11 for websites, 14 for mobile apps, 15 and 16 for agents and automations).
18. NEW (owner, 2026-12-06): MOCKUP VS BUILD. Default stays: for a new or changed screen the assistant shows a mockup first and builds after the owner approves. The assistant may skip the mockup and build straight in its own best style when the screen is small and a mockup would cost more than a change later, and then says so in one line so the owner can ask for changes.
19. NEW (owner, 2026-12-06): DO NOT CHANGE THE LOOK OR STRUCTURE OF THE EXISTING SCREENS. The owner likes the current Synkrave screens (see docs/UI-REFERENCE.md, made from his own screenshots) and wants to improve them himself later. Any Mode A screen must fit into the existing screens and the existing style. No new layout, no new navigation, no redrawing. The first mockup (phase 12) was drawn without looking at the real screens and the owner rejected it: it is discarded and must not be used. UI phases (12, 13, 20) are POSTPONED until the owner asks for them. All other phases go first. This includes the mobile app part of phase 12: the parity rule (17) applies only once the owner restarts a UI phase, so never treat a postponed UI part as the "next pending phase" and never argue for it.
16. NEW: if a phase will not fit in one reply, say so BEFORE starting and propose a split. If CI fails, say WHICH FILE first, wait for it, then give the full corrected file.

### Rule added 2027-01-01: give the upload command with every ZIP
Every time a new ZIP is delivered, the reply must include this exact command in one code block, changing only the ZIP file name to the new file's real name. Do not change the URL or anything else.

```bash
UPD_CONFIRM=yes repo-update <<'EOF'
https://github.com/akramaliaa1638507-dot1/Synkrave.com.git
Synkrave_phaseNN.zip
EOF
```

If the phase has SQL, say so BEFORE the command: the SQL is run in Neon first.

Repeated by the owner on 2027-01-02 (it was missed once): this applies to EVERY file the assistant hands over for the repo, without being asked. Give the full project phase ZIP, never a partial "fix" ZIP, and put the command with that ZIP's real name in the same reply. PLACE (owner, 2027-01-02): the command is the LAST thing in the final message, after the file. Text written before the file can be hidden on the owner's phone. ORDER (owner, 2027-01-02, replaces 'last'): file first, the command IMMEDIATELY after it, details after the command.

## Product decisions (2026-12-05)

- **Mode A (default)** and **Mode B (Blueprint only)**. Mode B is exactly today's behaviour and must not change. Phase 9 adds a regression test for that.
- **Build targets in Mode A:** Next.js with Tailwind (websites), Expo React Native (mobile apps), a TypeScript agent project and a TypeScript automation project.
  The build spec is platform neutral, so all targets share one pipeline. Only generators and previews differ.
  Website plus App is the Next.js and Expo projects made from one spec. Web Platform is the Next.js project with whatever backend option is chosen below.
- **Agents and automations are complete projects too (owner decision 2026-12-05).** The generated project is code the customer owns and runs on the customer's OWN accounts
  (their Vercel, their own model key for agents, their own runner for automations). Synkrave generates, previews, fixes and exports or deploys it. Synkrave does NOT host or run
  customer agents or automations 24/7 (default assumption, open decision 9). The first version uses a small fixed set of agent tools and automation integrations (open decision 10).
  Mode B still produces the blueprint only for all kinds, unchanged.
- **Mobile is not dropped silently.** If phase 8 shows mobile cannot be delivered safely (cost or preview reliability), the phase 8 report says so and proposes a change.
- **Build spec reuses existing code:** the zod-to-tool pattern in `lib/kind-tools.ts`, the Anthropic client in `lib/anthropic.ts`, pricing in `lib/edit-pricing.ts`,
  the failure and refund pattern in `lib/generation-job.ts`. No second system next to it.
- **Cost control: measure first.** Phase 8 measures real token cost for one prompt to one working multi-file Next.js site and one working Expo app (and, added 2026-12-05, one sample agent project and one sample automation project),
  and compares preview options. Credit pricing, free-tier limits and the Starter plan are decided AFTER measured cost (phase 19).
  Model rates stay in `backend/src/config/models.ts` as the only source of truth. Plan: per-job token caps, a cap on fix attempts,
  prompt caching, and a cheaper model for small edits (today only one model is runnable, so a second one needs owner-verified rates first).
- **Backend stays Express 5 on Vercel with Inngest.** Known limits (read from the code): functions run at most 300 s (`backend/vercel.json`),
  one model call has a 100 s timeout and one retry (`lib/anthropic.ts`), output per call is capped (12,000 tokens for blueprints).
  Running `npm install` or `next build` cannot be done inside these functions. Phase 8 proposes where builds and previews run.
- **Phase 8 findings (2026-12-06, details in docs/PHASE-8-FINDINGS.md):**
  verified current prices (Fable 5.2 8/40, Opus 5.5 4/20, Sonnet 5.5 2/10, Haiku 5.5 0.10/0.50 per million tokens; models.ts still runs Fable 5.1 at 10/50, left untouched because it is Mode B's model).
  Web preview: rented sandbox (Vercel Sandbox first candidate) tried first. Mobile: deliver, default preview is react-native-web in the same kind of sandbox, labelled approximate (provisional until the measured run).
  Previews and any machine that runs generated code must be on a different domain than synkrave.com and hold no secrets.
- **Until phase 19, Mode A is for allowlisted accounts only** (owner and testers), because Mode A costs real money per run and there is no pricing yet.

## OPEN DECISION: backend of generated apps (decide in phases 8 and 9, owner chooses BEFORE phase 10)

Customer-generated apps often need login and stored data. Synkrave does NOT run a hosted database for customers.
Options (costs of third-party plans are not stated here because they are not verified; phase 8 checks them):

| Option | What it is | Cost to Synkrave | Risk |
|--------|------------|------------------|------|
| A. Frontend only, sample data (labeled in the UI) | Login and data are fake or in-memory. Clearly marked. | Lowest. No extra code. | Customers may expect a real backend. Must be labeled everywhere. |
| B. Customer-owned Supabase | Customer creates a project and enters URL and public key. Generator writes supabase-js code and a SQL file the customer runs. | More generated code and prompts, more tokens. | Wrong access rules in generated SQL can expose data. Needs strict generated-SQL tests. Keys must never be stored by Synkrave beyond the existing encrypted token pattern. |
| C. Customer-owned Neon plus generated server routes | Next.js route handlers with a database URL secret on the customer's Vercel. | Most generated code and auth to build. | Highest failure rate and cost. Web only (mobile would need a separate API). |
| D. Local data only (browser or phone storage) | Works offline, no accounts. | Low. | Data loss. Fake login confuses people. |

Proposal (a proposal, not a decision): first version = A (with D as the way "sample data" is stored). Revisit B after launch data exists.
If the owner chooses A, the phase 9 report states the limit "frontend only with sample data" and every Mode A screen shows it.

## Protect the existing system

- Additive changes only. Do not rename, delete or rewrite existing files, routes, tables or env names unless a phase needs it, and then list those files in the phase plan first.
- New features sit behind a flag that defaults to off. Today there is NO feature-flag mechanism in the backend (read from the code). Phase 9 adds one:
  env `MODE_A_ENABLED` (default off) plus an allowlist of user ids. Each new env name is listed in that phase so the owner can add it in Vercel.
- Database changes follow the existing pattern: a reviewed file in `backend/manual-sql/` run in Neon and recorded in `schema_migrations`.
  Additive, reversible (each file carries a commented DOWN section), never destructive. Existing columns, CHECK constraints and enums stay as they are.
  Known fact: `generation_history` and `projects.latest_blueprint` have CHECK constraints that expect a blueprint shape, so generated file sets and build specs get NEW tables.
- Do not touch auth, billing, webhooks or Lemon Squeezy code unless a phase requires it, and say so explicitly. Phase 19 is expected to touch pricing and plans.
- Existing tests must keep passing (about 305 backend test cases by a simple count, 5 web test files, mobile typecheck only). New code ships with tests. State clearly which were run.

## How every later phase works

1. Owner uploads the latest ZIP and writes "next" or "brief dekho".
2. Assistant reads this brief, finds the first phase marked [Pending] in docs/ROADMAP.md, does it, nothing else.
3. Delivery: `Synkrave_phase<number>.zip` with the real number (full project), updated brief (status, open items, decisions, log), `docs/LATEST-PHASE.md`.
4. Report has four parts: built, tested, NOT tested, open problems. Ends with the real numbers, for example "Phase 8 complete. Write next for phase 9."
5. A phase that needs the owner's manual work (live checks, credit, settings) is closed only after the owner reports the result. The report says so.

## Facts that matter (kept from the old brief)

- CONFIRMED 2026-12-05 (owner's git output): `origin/main` and `origin/next-migration` are the same commit, 2a86a0d2f5a8b66e0f816b852e69c57bb0c4d3c3. The old `web` and `frontend` folders are already gone from `main`. The merge gate is closed.
- OLD (written 2026-11-14, now outdated, kept for the record): www.synkrave.com runs `web` from `main`, the Vercel Root Directory of synkrave-web is `web-frontend`, and a new production deploy from `main` fails until the merge gate.
- Dependabot is now active (branches exist on origin, for example @anthropic-ai/sdk 1.8.0, eslint 10, actions checkout 7, setup-node 7). Do NOT merge any of them without a phase saying so. The SDK bump leaves the range the code was written for (`>=0.65.0 <1.0.0`) and matters for code generation.
- Never overwrite backend CORS_ORIGIN (value unknown, Sensitive).
- Pricing rule: strict 2x credit markup on token cost (`PROFIT_MARGIN_MULTIPLIER` in lib/edit-pricing.ts).
- Custom prompt limit is 1,000 characters everywhere (the database allows 4,000). Mode A may need longer descriptions: decide in phase 9, do not change silently.
- Google sign-in is in Testing mode on purpose. Test on the real domain or the branch address, never on a random preview URL for Google sign-in.
- Anthropic funds are empty for now. Generation failing with "credit balance too low" is expected until the owner adds credit. Phase 7 and phase 8 both need credit.

## Where the work happens (owner asked 2026-12-06)

| Part | Technology | What changes in it | When |
|---|---|---|---|
| `backend/` | Node.js, Express 5 | Mode A spec, pipeline, generators' server side, credits | Phases 9, 10, then 13 to 17 as needed |
| `web-frontend/` | Next.js, Tailwind | NOTHING until the owner asks. Later: Mode A fitted into the existing screens (phases 12, 13, 20), never a redesign | Postponed by the owner (rule 19) |
| `mobile-app/` | React Native, Expo | NOTHING until the owner asks. Later the same as the web app, in the same phase (rule 17) | Postponed by the owner (rule 19) |
| Generated web project | Next.js, Tailwind | Code written FOR customers, not this repo | Phase 11 |
| Generated Expo project | React Native, Expo | Code written FOR customers, not this repo | Phase 14 |

Phases 7 and 8 changed no file in `backend/src`, `web-frontend` or `mobile-app` (only `backend/spike`, tests, docs and a workflow).

## Mode A switch (added in phase 9)

Mode A is OFF unless the backend has `MODE_A_ENABLED=1` AND the user is in `MODE_A_ALLOWLIST` (user ids or emails, comma separated). With either missing, `/api/build/*` answers 404 exactly like a path that does not exist, even for people who are not signed in. Both env names are optional and nothing needs to be added in Vercel until the owner wants to try Mode A.
The table `build_specs` must exist before Mode A is switched on: run `backend/manual-sql/2026-12-06_build_specs.sql` in Neon (one statement at a time, the file says how). Until then nothing reads it.
Mode A routes so far: `POST /api/build/route`, `POST /api/build/spec`, `GET /api/build/spec/:id`, `POST /api/build/start`, `GET /api/build/jobs/:id`. No credits are charged yet (phase 19). `/api/build/start` works for the targets web (since phase 11), expo (since phase 14), agent (since phase 15) and automation (since phase 16). All four targets work. A website plus app spec is two jobs, one per target, one after the other (pass `target`). Also `GET /api/build/jobs/:id/file?path=` reads one generated file.
Phase 10 added a second table file, `backend/manual-sql/2026-12-06_build_jobs.sql` (run it after the first one, same way). Phase 21 added the protection env names (all optional): `MODE_A_PAUSED`, `MODE_A_DAILY_USER_CAP_USD`, `MODE_A_DAILY_TOTAL_CAP_USD`, `MODE_A_SPEC_LIMIT`, `MODE_A_START_LIMIT`, `MODE_A_FIX_LIMIT` (see backend/.env.example). Optional backend env names, all with safe defaults: `MODE_A_MODEL_ID`, `MODE_A_SMALL_MODEL_ID`, `MODE_A_JOB_COST_CAP_USD` (default 1.5, a placeholder), `MODE_A_MAX_FIX_ATTEMPTS` (default 2, a placeholder), `MODE_A_GROUP_MAX_TOKENS` (default 16000, a placeholder).

## Gate for phase 10 (lifted by the owner on 2026-12-06)

The gate (phase 8 numbers first) was set by the assistant. On 2026-12-06 the owner said to skip the results and start. Phase 10 was built with PLACEHOLDER limits (job cost cap, repair attempts, output tokens per call) that can be changed in the backend environment without new code. Real numbers from the phase 8 run replace them later. The generated-app backend is assumed to be option A (frontend only, sample data) until the owner chooses otherwise.

## Audit findings (2026-12-05, read only, nothing run)

See docs/ROADMAP.md, section "Audit 2026-12-05". Short version: blueprint system is solid and tested; there is no code generation, no feature flags,
no build or preview runtime, one runnable model, and the old branch and live checks are still open.

## Open decisions

| # | Decision | Owner needs to | By when |
|---|----------|----------------|---------|
| 1 | Anthropic credit (also unlocks the deferred phase 7 live checks) | Add credit, say how much he can spend | Before phase 8 runs |
| 2 | Merge gate | DONE: confirmed 2026-12-05, main and next-migration are the same commit 2a86a0d | closed |
| 3 | The "PHP hacking news" point (written nowhere) | Say what it was, when he remembers | Not blocking |
| 4 | Branch rule | DONE: keep working on next-migration | closed |
| 5 | Generated app backend (A, B, C, D above) | Choose | Before phase 10 |
| 6 | Mockup-first rule for UI phases | DONE 2026-12-06: mockup first by default, small screens may be built straight (rule 18) | closed |
| 7 | Prompt length limit for Mode A | PROPOSED in phase 9: 4,000 characters (Mode B stays 1,000). Owner may lower it | Optional |
| 8 | Credit prices, free tier, Starter plan | Choose from measured cost | Phase 19 |
| 9 | Agents and automations run on the CUSTOMER's own accounts (default), not hosted by Synkrave. Confirm | Confirm or change | Before phase 8 |
| 10 | Which agent tools and automation integrations in version 1. PROPOSED in phase 15 for agents: tools read sample data or calculate only, outside actions are labelled demos. DECIDED for automations in phase 16 (owner: make it real): four fixed connectors without OAuth (https request to allowed hosts, Slack webhook, Discord webhook, email through Resend), real sending only when AUTOMATION_LIVE=1 | Confirm the dry-run default | Optional |
| 11 | Move the website and backend from Vercel Hobby (non-commercial use only, verified) to Pro before charging anyone | Do it, and tell me the plan he picked | Before phase 21 launch, ideally before phase 19 |
| 12 | (Blocks nothing now, but the limits stay guesses until it is done.) Run the measurement: new Anthropic key plus credit, GitHub secret ANTHROPIC_API_KEY, push to main, tap Run workflow (steps in docs/PHASE-8-FINDINGS.md section 8) | Do it and send the Summary | Before phase 10 |
| 13 | Which model Mode A uses (Fable 5.2, Sonnet 5.5 or a mix). Mode B's model is a separate decision | Choose after the numbers | Phase 14 at the latest (until then Mode A uses the default model) |
| 14 | Payment provider: Paddle or Lemon Squeezy (which one approved the account) | DONE 2026-12-30: Paddle. Request sent, not approved yet | closed |

## Remaining work (as of 2027-01-01, after phase 35)

Read this first. Code delivered is not the same as tried in real use.

### Owner and Paddle
1. Paddle identity check: waiting (documents sent 2026-12-29). Domain synkrave.com is approved.
2. Paddle Live: 3 products, 6 prices (Starter 9/90, Pro 29/290, Elite 79/790 USD). Enterprise has no public price: from 299 a month, billed by hand.
3. Vercel settings: PADDLE_ENV, PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, six PADDLE_*_PRICE_ID (backend); NEXT_PUBLIC_PADDLE_CLIENT_TOKEN, NEXT_PUBLIC_PADDLE_ENV (web). Paddle: default payment link /pay and webhook /api/webhooks/paddle.
4. Anthropic API credit: without it blueprints and builds do not work.
5. Vercel Pro before taking money.
6. Neon: confirm backend/manual-sql/2026-12-31_passkeys.sql has been run.

### Never tried in real use
- One build from request to deploy (phase 26), including a failed deploy fix (28).
- Payment, upgrade and unused-share refund (25, 27, 31).
- Website passkey (32). Mobile passkey (34). Generated site and app sign-in (29, 35).
- The new design prompts (33).

### Not built
- Live preview of a build (needs Vercel Pro).
- Build model: since phase 39 a build uses the model chosen for its spec (`MODE_A_MODEL_ID` overrides everyone). Sonnet and Opus are still not compared on the same request. Free blueprints stay on Haiku.
- Blueprint and chat edit output limits were not raised in phase 39 (they feed the credit check). Raise them only if a `too_large` error shows up.
- Mobile app release: app build, ANDROID_CERT_SHA256, APPLE_TEAM_ID, PASSKEY_ANDROID_ORIGINS, and /.well-known on synkrave.com answering without a redirect.
- (Password reset and email confirmation in generated sites: built in phases 36 and 37, not yet tried.)
- Screen work the owner postponed earlier (see ROADMAP.md).

### Enterprise billed by hand
The Paddle transaction needs custom_data.user_id, or the webhook cannot match the account.

## Log

- 2027-01-02 (phase 42): manual real model check added (workflow model-smoke). Reply order: file, command, details.

- 2027-01-02 (phase 41): voice typing loop fixed on web (read only). Upload command now goes last in the reply.

- 2027-01-02 (phase 40): rejected AI requests now say so instead of "try again". Nothing run.

- 2027-01-02 (phase 39): newer models reject a forced tool call, so Opus, Sonnet and Fable requests would fail with a 400 (from provider docs, not seen in a live call). New backend/src/lib/tool-call.ts. Builds now use the chosen model. Full test run, typecheck and real model call NOT done. Owner repeated the upload command rule.

- 2027-01-01 (phase 38): owner asked for Passkeys in the Menu, not Account, and asked how Google accounts add one.

- 2027-01-01 (phase 37): email confirmation in generated websites. Nothing run.
- 2027-01-01 (36.1): adding a passkey now says when the password is wrong, instead of asking for it again. Seen by the owner on the live site.

- 2027-01-01 (phase 36): upload command rule added. Password reset for generated websites. Nothing run.
- 2027-01-01 (35.1): owner asked for all remaining work to be listed in the brief. Documentation only.
- 2027-01-01 (phases 34 and 35): owner asked for both now, not after launch. Nothing run.

- 2027-01-01 (phase 33): owner said start. Design prompts improved, Enterprise sheet made with the existing $299 price. Nothing run against a model.

- 2026-12-31 (phase 32): owner asked for passkeys "with Better Auth". Synkrave does not use Better Auth, so they were added to the existing sign-in with SimpleWebAuthn, web only. Nothing run.

- 2026-12-31 (31.1): typecheck failed on one untyped parameter in routes/admin.ts. Fixed, not yet run in CI.

- 2026-12-31 (phase 31): owner decided refunds cover only unused credits, and yearly plans are sold. This replaces the phase 30 full refund wording.

- 2026-12-31 (phase 30): documents sent to Paddle on 2026-12-29, no answer yet. Refund wording, privacy and pricing corrected for domain review. Owner asked to fix anything Paddle might reject.

- 2026-12-31 (29.2): CI ran 702 backend tests, 701 passed. The failure (.env.example protected by mistake since 29) is fixed; the fix itself has not run yet. The web build page files are now in Git.

- 2026-12-31 (29.1): minimum better-auth in generated sites raised to 1.7.16 (security advisories). Core tables unchanged according to the upgrade guides. Not installed or run.

- 2026-12-31 (phase 29 part A): owner chose Neon over Supabase for generated websites (decision 5). Nothing run.

- 2026-12-30 (phase 28 part A): failed Vercel deploys of builds can be read and fixed from web and mobile. Nothing run.

- 2026-12-30 (phase 27 delivered, owner said to leave phase 26 open): self-serve upgrade on web and mobile. New SQL file. Nothing run.

- 2026-12-30 (phase 26 started): launch checklist rewritten, CI runs the Paddle SQL. Waiting for the owner: CI result and sandbox run.

- 2026-12-30 (phase 25 delivered): payment code moved to Paddle. Run manual-sql/2026-12-30_paddle.sql before deploying. Nothing run.

- 2026-12-30 (phase 24 delivered): owner sent a request to Paddle; no payment account is approved yet. Text on mobile legal pages, helper knowledge and web terms updated. Payment CODE is still Lemon Squeezy (phase 25). Phases 25 to 29 renumbered in docs/ROADMAP.md.
- 2026-12-30 (audit, then phase 23 delivered; owner said to start fixing in phases). Found by reading the code, nothing run: (a) web build page missing because of .gitignore, fixed in phase 23; (b) web legal and pricing pages say Paddle, backend and mobile pages say Lemon Squeezy; (c) no webhook handling removes credits on a refund although the refund page says they are removed; (d) paid users cannot change plan themselves; (e) launch checklist still describes an allowlist that the code no longer uses. Plan: phases 23 to 28 in docs/ROADMAP.md.
- 2026-12-22 (batches 1 to 9): see docs/CHANGES-batches-1-to-9.md. Templates and prompt text not changed (last batch). Syntax checked only; CI and phone not run.
- 2026-12-19 (voice, step 3): ROOT CAUSE on the owner's phone: the app "Speech Recognition and Synthesis from Google" had its Microphone permission set to Not allowed. After it was allowed, Google AI Mode and Synkrave voice typing both worked. No OPENAI_API_KEY is needed for this phone; the server path stays off. Code change: when the server answers 503 voice_unavailable, the saved "use server" choice (localStorage synkrave-voice-server) is removed, so a phone is not stuck on a path that cannot work. Stamp voice-2026-12-19-c. Syntax checked only; CI and phone not run. Known gap: the message shown after the phone service fails still says Synkrave will use its server, which is wrong while the key is missing.
- 2026-12-19 (voice, step 2): phone log showed build voice-2026-12-19-a ran, so no stale cache. Test 2: aborted, stopped by tap at 4s, audio false (owner pressed Stop): the code stayed silent on purpose. Test 1: not-allowed at 0.5s (cause unknown). Fix: Stop after 2s or more with no audio now shows the server message and remembers the server path. Build stamp is now voice-2026-12-19-b. Syntax checked only.
- 2026-12-19: voice typing debug (task A, step 1). Owner's phone at 4:52 PM showed only start, error aborted, end and no message. Read from the code: the new message code runs on every aborted-with-no-audio error unless the session was marked stopped, so the cause is either stopped=true (tap, disabled or unmount) or old JavaScript on the phone; this is NOT yet proven. Added a build stamp and flag values to the ?voicedebug log (web-frontend/hooks/use-voice-input.ts only). Syntax checked only. One more phone test settles it.
- 2026-12-17: voice typing through the server (OpenAI) added as fallback, off until OPENAI_API_KEY is set. Privacy pages updated. Not run yet.
- 2026-12-17: voice log shows the phone cancels the session before capturing sound (aborted, no audiostart). Message added; phone-side fix needed.
- 2026-12-17: voice still fails on the owner's Android Chrome after the interim-results change; ?voicedebug event log added to find the cause.
- 2026-12-17: web voice input reworked for Android Chrome (interim results, honest error messages). Not tested on a phone. Two-buttons change confirmed working by the owner.
- 2026-12-17: Mode A testers get both Build and Generate Blueprint buttons. Not run yet. R2-5, M6, S1 done.
- 2026-12-17 (review R2-5, JavaScript errors only): mobile error reporting added, off until EXPO_PUBLIC_SENTRY_DSN is set. S3 CI green.
- 2026-12-17 (review S3): phone sign-in token moved to expo-secure-store. Not installed or run yet.
- 2026-12-17: format workflow added, knip CI command fixed. After the format commit, ask the owner for a fresh repository ZIP before any code change.
- 2026-12-17: the ai_unavailable change did not cover the build path; web now shows *_upstream_error messages. Not run yet.
- 2026-12-17: PR 19 merged and live. Owner states Anthropic has never had a balance. Added a clear ai_unavailable message. Not run yet.
- 2026-12-16 (review R2-2 part 2): email code card in web and mobile. Off until EMAIL_VERIFICATION_FROM is set. CI #24 green.
- 2026-12-16 (review R2-2 part 1): email confirmation backend, off until EMAIL_VERIFICATION_FROM is set; screens not built. CI #23 green.
- 2026-12-16 (review R2-3, part): account deletion empties that person's payment event payloads. Not run yet. CI #22 green.
- 2026-12-16: user isolation test added, not run yet. CI #21 green. Real build waits for Anthropic credit. Work is on next-migration, not main.
- 2026-12-16 (review S4): route inventory test added, not run yet. CI #20 (M3) green.
- 2026-12-16 (review M3): Privacy and Terms updated for project builds, web and mobile copies. CI #19 (phase 12 mobile) green. No lawyer review yet.
- 2026-12-16 (phase 12, mobile part B2): Deploy, Git, ZIP on the mobile build screen. Not uploaded yet (with B1). Syntax checked only.
- 2026-12-16 (phase 12, mobile part B1): chat fixes on the mobile build screen. CI #18 (part A) green. Syntax checked only. Part B2 (Deploy, Git, ZIP) next.
- 2026-12-16 (phase 12, mobile part A, owner asked for it): tester Build button, Builds list, build screen with progress and files. Syntax checked only. Part B (chat fixes, Deploy, Git, ZIP) is next. Owner reports round 2-1 CI green and merged.
- 2026-12-12 (review round 2): docs/REVIEW.md section 8. One real security finding, fixed in code: R2-1 pre-account takeover (password sign-up does not verify the email; Google sign-in joined to the existing account and kept the stranger's password). New backend/src/lib/google-link.ts, used in routes/auth.ts; 3 pure tests (tests/lib/google-link.test.ts) ran in the sandbox; the route itself needs the CI database. Other round 2 items: no email check at sign-up (R2-2), payment event payloads and audit log emails stay after account deletion (R2-3), deletion blocked on a paid plan (R2-4, ask the lawyer), mobile has no crash reporting (R2-5).
- 2026-12-12 (review round 1, owner asked for a full review before launch): docs/REVIEW.md. First pass, mostly backend (sign-in, sessions, cookies, origins, Google sign-in, payment webhook, wallet, secret storage, public routes). Result: 7 must-fix (payments never tested against Lemon Squeezy, Mode A never run with a real model, legal pages older than Mode A, Vercel Hobby, no backup plan, history secret scan unread, no Sentry rules or uptime check), 9 should-fix, 2 later, and a list of what was verified good. No code bug that loses money or leaks data was found in the parts read. Round 2 (web and mobile screens, account deletion, emails, Inngest outside Mode A, admin pages, load) is still open. Order chosen by the owner: review first, then mobile Mode A parity.
- 2026-12-12 (owner rule: every check runs ONCE): backend-tests.yml, web-tests.yml and mobile-tests.yml are retired to manual-only stubs (uploads cannot delete files). All their checks live in ci.yml. Their one extra duty, refreshing package-lock.json from package.json and committing it back ([skip ci]) on main and next-migration, moved into CI's Test job (matrix: backend and web-frontend), with a pull --rebase retry because both can push at once. Web jobs now also sync the lock before npm ci. Difference to know: the web dependency audit used to be blocking in web-tests; in CI it is advisory (the reference layout). Not run yet.
- 2026-12-12 (CI triggers): the owner looked at the backend-tests page and saw only 3 jobs for next-migration and for pull request #18. That page lists the OLD workflow only; the new "CI" workflow is its own entry in Actions. ci.yml did not run on pushes to next-migration (it listed only main). Added next-migration to its push branches.
- 2026-12-12 (CI #2): everything green except one backend test: tests/db/migrations.test.ts "every file in manual-sql is already recorded". Cause: the new file backend/manual-sql/2026-12-12_mode_a_all_in_one.sql was not listed in the INSERT INTO schema_migrations list at the end of baseline.sql. Fixed by adding it there. RULE: every new dated .sql file in backend/manual-sql must be added to that list in baseline.sql in the same change, or this test fails. (Uploads cannot delete files, so moving the file out was not an option.)
- 2026-12-12 (CI build job): first full CI run (#1 on main) was green except the advisory Format and Unused code. Owner asked for the Build job to cover the backend too. "Build (backend, web)" now also compiles backend/src to JavaScript in a temporary folder (tsc --noEmit false, fails on any error or if fewer than 100 files come out), then builds the web app. Mobile is already covered by the "Mobile bundle" job (expo export android).
- 2026-12-12 (CI laid out like the owner's other project): new .github/workflows/ci.yml, workflow "CI". Blocking, feeding `ci-ok`: Test (matrix: backend, web-frontend), Lint, Typecheck, Build (web), Mobile bundle, Database (Postgres), Secret scan. Advisory: Format, Unused code, Browser tests (real headless Chromium via Playwright, .github/scripts/browser-smoke.mjs), Dependency audit. Secret scan also reads the old history with gitleaks as a report-only step. The first ci-extra run showed: Secret scan, Database, Web smoke, Mobile bundle green; history scan, Format, Unused code red. ci-extra.yml is now a manual-only stub (uploads cannot delete files; it can be deleted on GitHub). The older backend-tests, web-tests and mobile-tests still run next to CI; switch them off once CI has been green for a while, so every check runs once. Mobile typecheck only reports (never had a confirmed green). Not run yet: the whole of ci.yml.
- 2026-12-12 (owner asked for more checks, like another project of his): new workflow .github/workflows/ci-extra.yml with 8 jobs, run on pushes to main, pull requests into main and by hand. BLOCKING: `secret-scan` (backend/scripts/secret-scan.mjs, own scanner, ran clean on all 631 files; 4 tests) and `ci-ok`. ADVISORY (continue-on-error, may show red without stopping anything): history-scan (gitleaks), database (baseline.sql on an empty Postgres 16, then the Mode A all-in-one SQL twice), web-smoke (build, start, ask 2 pages; not a real browser test), mobile-bundle (expo export android), format (Prettier, default style), unused-code (knip). None of the advisory jobs has run yet. The assistant advised against format, unused-code and browser tests for now (noise, no agreed style, screens not final); added anyway as advisory at the owner's request. Existing workflows untouched.
- 2026-12-12 (owner decision: open Mode A on production, testers only): added backend/manual-sql/2026-12-12_mode_a_all_in_one.sql, the four build SQL files joined into ONE DO block (one statement, all or nothing, safe to repeat) because the Neon editor runs one statement per run and the four files hold 21. Plan: run it on the PRODUCTION database, check synkrave.com/api/admin/mode-a-status shows all 4 tables true, then set MODE_A_ENABLED=1 and MODE_A_ALLOWLIST=<owner email> on the production backend only. MODE_A_CHARGING stays off. The SQL itself was not run here (no database); its statements are the ones already run on the preview database.
- 2026-12-12 (audit race): audit on main (#140) still red after package.json got zod ^4.6.7 back. Cause: the `test` job rewrites package-lock.json (bot commit, [skip ci]) while the `audit` job, started at the same moment, reads the OLD lock. Fix in .github/workflows/backend-tests.yml: the audit job now runs the same `npm install --package-lock-only` first (no commit) on main and next-migration. Evidence zod 4 itself is clean: pull request #14 (fix-dependencies) passed all three jobs with it.
- 2026-12-12 (audit red again on main after the merge of next-migration): the backend `audit` job on main still reported zod below 4.6.6 (2 high). Most likely cause: a ZIP from the assistant carried the OLD backend/package.json (zod ^3.25.76), which put zod 3 back after the fix pull request #14 and made the CI lock refresh (bot commit "refresh package-lock.json") regenerate the lock with zod 3. Fix: the assistant's copy now has zod ^4.6.7 and the override in backend/package.json, so ZIPs no longer revert it. RULE for every later ZIP: backend/package.json and package-lock.json files are only authoritative when the phase report says dependencies changed; the repo's lock file wins otherwise. To correct main: run the `fix-dependencies` workflow on branch main, open the printed link, create the pull request, merge when green.
- 2026-12-11 (admin diagnostic): added GET /api/admin/mode-a-status (admin only, read only). Every Mode A route answers the same plain 404 "Route not found." when the switch is off, when the person is not on MODE_A_ALLOWLIST, or when the server runs old code, so a tester could not tell which. The new route says it: deployment (environment, commit), flags, whether the caller is allowed, which of the 4 build tables exist, whether ANTHROPIC_API_KEY is set, caps, and a list of problems. Yes/no answers and counts only, no secrets. Files: codegen/mode-a-status.ts (pure), routes/adminModeA.ts, one line in routes/index.ts, tests/lib/mode-a-status.test.ts (4 tests, ran in the sandbox).
- 2026-12-11 (CI typecheck fix): the first CI run of this code also failed `npm run typecheck` on routes/build.ts (files.sort callback, implicit any) because `db` is typed as any (lazy Proxy in db/client.ts). The line was older than phase 21; the typecheck had never been confirmed green. Fixed by writing the row type out. The assistant's own type check had filtered out that error kind as noise, which is why it slipped through.
- 2026-12-11 (first blocking audit result): backend audit found 9 problems (1 critical cross-spawn, 3 high incl. zod below 4.6.6 and systeminformation). The backend tests themselves passed. Added .github/workflows/fix-dependencies.yml (manual): moves backend zod to ^4.6.7 (code imports "zod/v4", kept by zod 4), forces Inngest onto the same zod via overrides, runs npm audit fix in backend and web, pushes a branch for a pull request. Not run yet; the lock file could not be rebuilt here (no network).
- 2026-12-11 (phase 22 delivered, docs only): docs/LAUNCH-PLAN.md. Honest starting position (no preview, Mode A never used end to end, build cost unknown, full refunds on failure, free specs), positioning, founding-member offer (credit grants through the admin route, no lifetime deals, no discounts before cost is known), credit math per plan from the code (worst-case build = $3.00 charged: Starter 3, Pro 9, Elite 26 builds a month), channels, unit-economics model (margin 2 x (1 - failure rate) before fees), onboarding, metrics with read-only SQL for Neon (not run), cost watch, triggers and actions when cost is too high, stage timeline. Every number marked measured, from the code, or guess.
- 2026-12-11 (phase 21 part 2 delivered): Mode A alerts (log line "[mode-a-alert]" plus Sentry event for failed builds, stuck builds, the daily total cap and an unreadable spend check; ids and codes only), dependency audit now BLOCKING in backend and web CI, a free manual load-check workflow (health, database, Mode A hidden, sign-in limit; no model calls), rollout entry MODE_A_ALLOWLIST=* (everyone, only while MODE_A_CHARGING is on), and docs/LAUNCH-CHECKLIST.md with stages 0 to 4. Existing files touched: codegen/flags.ts, codegen/build-inngest.ts, codegen/guard-gates.ts, routes/build.ts, both CI files, .env.example.
- 2026-12-11 (owner correction): the assistant wrongly argued that the mobile part of phase 12 had to come before phase 21, quoting the parity rule. Wrong: rule 19 postpones the UI phases (12, 13, 20) until the owner asks, and that wins. The existing screens are approved and are not touched. Tracker, this brief and LATEST-PHASE.md corrected so no later reply raises it again. Next phase is 21 part 2, then 22. Docs only.
- 2026-12-11 (phase 21 part 1 delivered, backend only): Mode A protection. New: pause switch MODE_A_PAUSED (new specs, builds and fixes answer 503, a running build stops at its next model step and is refunded by the normal fail path, reading and export keep working), daily spend caps from the database (MODE_A_DAILY_USER_CAP_USD default 10, MODE_A_DAILY_TOTAL_CAP_USD default 50, both guesses), Mode A burst limits (MODE_A_SPEC_LIMIT, MODE_A_START_LIMIT, MODE_A_FIX_LIMIT), hidden characters removed from prompts and fix instructions, and shared safety checks on all generated code (hidden characters, outside scripts, hidden connections, cookies, encoded code, coin miners). No table, no SQL, no screen change. Existing files touched: routes/build.ts, routes/buildEdits.ts, codegen/build-inngest.ts, codegen/validate-files.ts, .env.example.
- 2026-12-09 (phases 12 and 20, web app part): Mode A screens in the web app, for testers only, at the owner's explicit go-ahead (plan: reuse the existing project page, Git sheet and Vercel sheet). The Create button says Build for testers; a Builds list in My projects; a new build page with progress, files, chat fixes (accept, reject, undo), Deploy, Git and ZIP. New backend route GET /api/build/builds. No new table. Existing files touched: home-screen.tsx, projects-screen.tsx, use-git-push.ts, use-vercel-preview.ts (optional argument only), routes/index.ts. Type checked against real internal types with stand-ins for React; NEVER run in a browser. Mobile app part not started.
- 2026-12-09 (phase 19 part 2 delivered): charging for builds and chat fixes, backend only, behind a NEW switch MODE_A_CHARGING (off by default, on top of the Mode A switch and allowlist). Reserve the ceiling when a build or fix starts, settle to the real cost (provider cost x 2, whole credits) when it ends, refund in full when a build fails or a fix gives nothing usable. New ledger tables build_charges and build_charge_draws (SQL for the owner, also in baseline.sql). Credits go back to the exact grants they came from. Decisions taken for the owner at his request: same wallet, no new plan, testers pay, failures refunded, accept/reject/undo free, spec generation still uncharged. Existing files touched: build.ts, build-inngest.ts, buildEdits.ts, buildPricing.ts, baseline.sql. Pure part ran (11 tests); ALL database money code and its tests did not run: do not turn the switch on until CI is green and one real charge has been checked.
- 2026-12-08 (phase 19 part 1 delivered): pricing arithmetic and cost reading, backend only. build-pricing.ts (credits from cost by the existing 2x rule, per-target cost summary), GET /api/admin/build-costs (the measurement tool: tokens, cost, credits per build and per target), GET /api/build/pricing (ceilings only, charging off, no typical price). NOBODY CHARGED. Part 2 (ledger, reserve, settle, refund, MODE_A_CHARGING switch, allowlist) deliberately NOT built: no measured cost yet and money code cannot be run in the assistant's environment. Existing files touched: routes/index.ts only. Pure part ran (10 tests); routes and their 6 tests did not. Decisions needed from the owner listed in LATEST-PHASE.md.
- 2026-12-08 (phase 18 delivered): export and deploy of finished builds, backend only. ZIP, GitHub push (one commit, marker file) and Vercel deploy (production, Next.js) from the CURRENT files of a build. Secrets never pass through Synkrave: the deploy has no environment variables, the response lists what the customer must set. Provider facts checked by web search: Vercel create-deployment API, cron secret and the Hobby once-a-day limit, Resend send API (phase 16 README updated). Existing files touched: vercel-api.ts and github-push.ts (optional options only), routes/index.ts, the phase 16 README text. Pure core ran in the sandbox (10 tests); routes and their tests did not. No UI (phase 20), no new table.
- 2026-12-07 (phase 17 delivered): chat fixes on finished builds, backend only. The model proposes small file edits (replace, create, delete, at most 8), checked on a copy, one correction attempt, the person accepts or rejects, accepted fixes can be undone newest first, each build keeps a history. New table build_edits (SQL file for the owner to run in Neon, also added to baseline.sql). Fixed safety code of agents and automations cannot be changed by chat. Caps: cost per fix, fixes per build, tokens per call (all guesses). Existing files touched: routes/index.ts and baseline.sql. The pure core ran in the sandbox (25 tests); ALL database code and its 13 tests did not run. No UI (phase 20). Nobody charged yet (phase 19).
- 2026-12-07 (phase 16 delivered): the automation generator, backend only. A Next.js project the customer runs with their own keys: one route per trigger (secret required, refuses to run without one), a fixed workflow runner, four fixed connectors, a status page. The model writes only the steps. Real sending only with AUTOMATION_LIVE=1, otherwise a dry run. Existing files touched: generators/index.ts and one assertion in two tests. Pure logic and the generated connectors, runner and routes ran in the sandbox (40 new tests, strict typecheck of a generated project with stand-in React types); database and route code of the pipeline did not. The Resend format and Vercel cron facts are from memory, not checked. No preview (postponed). MANIFEST file dropped on the owner's request.
- 2026-12-07 (phase 15 delivered): the agent generator, backend only. A Next.js chat project the customer runs with their own key (plain fetch, no model SDK). Synkrave writes the loop, route, page and config; the model writes only tools and sample knowledge. Fixed limits for cost and input, rate limit best effort. Existing files touched: generators/index.ts and one assertion in the Expo test. Pure logic and the generated loop and route ran in the sandbox (31 new tests, strict typecheck of a generated project with stand-in React types); database and route code of the pipeline did not. Decision 10 proposal for agents written in LATEST-PHASE.md. No preview (postponed with the UI phases).
- 2026-12-06 (phase 14 delivered): the Expo (React Native) generator, backend only. Synkrave writes the project files (versions and the npm setting copied from the owner's own mobile app, tab layout, theme, two helper components), the model writes the screens. Checks for packages the project lacks, HTML tags, className, browser APIs, network requests. Registered for target expo. No existing file touched except generators/index.ts and the route test. Pure logic ran in the sandbox (106 tests in total, strict typecheck); database and route code did not. No preview (postponed with the UI phases).
- 2026-12-06 (owner rejects the mockup): the phase 12 mockup was drawn without looking at the real screens and the owner did not like it. He sent screenshots of his real app (Create, Projects, Account, side menu) and said the existing look must stay. Rule 19 added, docs/UI-REFERENCE.md written from the screenshots, the UI phases (12, 13, 20) are postponed, the next phase is 14 (Expo generator, backend). Docs only.
- 2026-12-06 (phase 11 delivered, plan split): the Next.js generator (backend). Phase 11 as first planned (generator, screens in both apps, live preview) did not fit one reply, so it was split: 11 generator (done), 12 screens in both apps, 13 live preview. All later phases moved up by two: the plan is now 16 phases, 7 to 22. Existing files touched: pipeline.ts and generator.ts (the validate hook now receives the spec), routes/build.ts. Auth, billing, webhooks, Lemon Squeezy untouched. Pure logic ran in the sandbox (83 tests in total, strict typecheck); database and route code did not.
- 2026-12-06 (phase 10 delivered): shared code generation pipeline (Inngest, validation without running code, repair loop with a cap, per-job cost cap, one active job per person, stored file set, status route), behind the Mode A switch, no generator registered yet. Existing files touched: lib/inngest/serve.ts (registers the new function), manual-sql/baseline.sql, routes/build.ts (the phase 9 file, extended). Auth, billing, webhooks, Lemon Squeezy untouched. Pure logic ran in the sandbox (26 tests, strict typecheck); the database, route and Inngest code did not run.
- 2026-12-06 (phase 9 delivered): short build spec (platform neutral, six kinds), Mode A/B routing, switch plus allowlist, table build_specs, three routes. Existing files touched: routes/index.ts, lib/kind-tools.ts (one word, export), manual-sql/baseline.sql. Auth, billing, webhooks, Lemon Squeezy untouched. Pure logic ran in the sandbox with a test stand-in and strict typecheck; the routes, database code and the model call did not run (no packages, no network).
- 2026-12-06 (owner rules): parity rule (web and mobile together, same phase), mockup-or-build rule, small Mode A screen in BOTH apps from phase 11 on. Docs only.
- 2026-12-06 (phase 8 delivered): spike tooling (backend/spike, workflow spike.yml, one test file), docs/PHASE-8-FINDINGS.md with verified prices, hosting and preview facts. No measured numbers yet (no network here, no Anthropic credit). Dry run of the script ran in the assistant's sandbox, real model calls did not. Mode B and all existing code untouched. Found: Vercel Hobby is non-commercial only (launch blocker, open decision 11).
- 2026-12-05 (phase 7 complete): merge gate confirmed done (same commit). Branch rule decided: stay on next-migration. Live checks and checklist ticks are NOT done: they are deferred, listed in docs/PHASE-7-RUNBOOK.md (parts B and C), and run on the day Anthropic credit is added, together with phase 8. The earlier rule that a phase closes only after every owner result was relaxed for phase 7 because the owner asked to move on and the remaining items need credit.
- 2026-12-05 (phase 7 part A result): main and next-migration show identical newest commits. Merge gate probably already done, one command confirms. Dependabot branches exist and are not to be merged yet. ZIP naming changed to Synkrave_phase<number>.zip with the real number. Docs only. Read only.
- 2026-12-05 (phase 7 start): docs/PHASE-7-RUNBOOK.md delivered (parts A to E for the owner). No code changed. Read only. The ZIP has no git history, so `main` could not be inspected; the owner runs two git commands to show it.
- 2026-12-05 (later): scope change by the owner. Agents and automations become complete generated projects. Total is now 14 phases, 7 to 20. New phases 13 (agent generator) and 14 (automation generator), later phases moved up by two. The earlier mention of another product covering hosted agents was removed on the owner's instruction. Docs only, read only.
- 2026-12-05: Brief and roadmap rewritten to phases only (7 to 18). Old LATEST-STEP.md moved to docs/history/phase-6-steps-3-to-6-last-step-report.md. Docs only, no code changed. Read only.
