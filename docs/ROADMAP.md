# Synkrave Roadmap

Synkrave upgrade: Phases 7 to 29 (23 to 29 added 2026-12-30 after an audit). Current: 19 (phases 11, 14, 15, 16, 17 and 18 delivered; the UI phases 12, 13 and 20 are postponed by the owner; limits are placeholders until the phase 8 numbers exist). Rewritten 2026-12-05 after a read-only audit of the ZIP.
Scope updated 2026-12-05: the owner wants agents and automations built as complete projects too, the same way as websites and mobile apps (phases 15 and 16).
Nothing was run or typechecked. Everything below was read from the code.

Phases only, no steps inside a phase. Each phase is delivered once, complete, as `Synkrave_phase<number>.zip` with the real number.
Phases 0 to 6 are history (archive at the bottom of this file). Nothing is renumbered.

## Current work (2027-01-02)

Details in PROJECT-BRIEF.md, section LAUNCH PLAN.

| Phase | Name | Status |
|---|---|---|
| 43 | Review and launch plan (docs only) | [Done] |
| 44 | Build money and limits | [Done] CI pending |
| 45 | Public pages | [Done] CI pending |
| 46 | Review | [Done] partial, see brief |
| 47 | Mobile store billing | [Done] CI pending |
| 48 | No wasted money | [Done] CI pending |
| 49 | Real agent tools | [Done] CI pending |
| 50 | Agent that works on its own | [Done partly] no approval or history |
| 51 | Agent team | [Done] CI pending |
| 52 | Automation abilities | [Done] CI pending |
| 53 | Automation reliability | [Done] CI pending |
| 54 | Try it inside Synkrave | [Pending] |
| 55 | One full real test (owner) | [Pending] |
| 56 | Go live | [Pending] |

## Progress tracker

Status values: [Pending] [In progress] [Done]

| Phase | Name                                                         | Status    |
|-------|--------------------------------------------------------------|-----------|
| 0 to 6 | Old roadmap (see archive). Phase 6 leftovers move to phase 7 | [Closed into phase 7] |
| 7     | Close old Phase 6 leftovers (live checks, go-live, funds, merge gate) | [Done] 2026-12-05 (merge gate confirmed; live checks deferred to the credit day, see runbook) |
| 8     | Cost and feasibility spike (no user-facing change)           | [Delivered 2026-12-06] tooling and research done, measured numbers pending the owner's run |
| 9     | Platform-neutral build spec plus Mode A/B routing (flag)     | [Delivered 2026-12-06] |
| 10    | Shared code generation pipeline (all four product types)     | [Delivered 2026-12-06] gate lifted by the owner, limits are placeholders |
| 11    | Next.js generator (backend, no screens yet) plus file reading | [Delivered 2026-12-06] |
| 12    | Mode A screens, first version, in the web app and the Synkrave Mobile App | [Web app part delivered 2026-12-09 at the owner's request, never run in a browser. Mobile app part asked for by the owner 2026-12-16: parts A, B1, B2 delivered, B1 and B2 not through CI] |
| 13    | Live preview of generated websites, in both apps             | [Postponed by the owner] UI plus needs Vercel Pro |
| 14    | Expo mobile generator (backend; the preview part waits with phase 13) plus website plus app wiring | [Delivered 2026-12-06] |
| 15    | AI agent generator (backend; the test chat screen waits for the UI phases) | [Delivered 2026-12-07] |
| 16    | AI automation generator plus dry-run preview (backend; the preview screen waits for the UI phases) | [Delivered 2026-12-07] |
| 17    | Chat-based fixes on generated code (backend; the chat box waits for the UI phases) | [Delivered 2026-12-07] |
| 18    | GitHub push, Vercel deploy and ZIP export for all generated projects (backend; the buttons wait for the UI phases) | [Delivered 2026-12-08] |
| 19    | Credits and pricing from measured cost                       | [Delivered 2026-12-09: part 1 pricing and cost view, part 2 charging behind MODE_A_CHARGING (off); needs CI and one real charge check before it is switched on] |
| 20    | Final Mode A screens in the web app and in the Synkrave Mobile App | [POSTPONED by the owner (rule 19). Not a next step. Starts only when he asks] |
| 21    | Hardening and launch checklist                               | [Done 2026-12-11 (part 1 backend protection, part 2 alerts, blocking audit, load check, rollout plan)] |
| 22    | Launch and first 100 customers plan                          | [Done 2026-12-11: docs/LAUNCH-PLAN.md] |
| 23 | Restore the web build page (/build/<id>), fix .gitignore | [Delivered 2026-12-30, syntax check only] |
| 24 | Paddle approval: legal and helper text say Paddle everywhere, terms describe the real product | [Delivered 2026-12-30, not typechecked] |
| 25 | Paddle checkout and webhook replace Lemon Squeezy, credits removed on refund | [Delivered 2026-12-30, syntax check only; needs SQL and a sandbox run] |
| 26 | CI green, one real end to end run (sign up, pay, build, export, refund), refresh the launch checklist | [In progress] checklist refreshed; CI and real run need the owner |
| 27 | Paid users change their own plan, with credits for the change | [Delivered 2026-12-30, upgrade only, syntax check only] |
| 28 | Live preview of builds, automatic repair of failed builds (continues phase 13) | [Part A delivered 2026-12-30: fix a failed deploy, syntax check only. Part B live preview needs Vercel Pro] |
| 29 | Generated apps with real sign-in and database | [Part A delivered 2026-12-31: websites, Neon and Better Auth, syntax check only] |
| 32 | Passkey sign-in on the website | [Delivered 2026-12-31, syntax check only; needs SQL] |
| 34 | Passkeys in the mobile app | [Delivered 2027-01-01, syntax check only; needs an app build and association settings] |
| 35 | Real sign-in in generated mobile apps (website and app builds) | [Delivered 2027-01-01, syntax check only] |
| 36 | Password reset in generated websites | [Delivered 2027-01-01, syntax check only] |
| 37 | Email confirmation in generated websites | [Delivered 2027-01-01, syntax check only] |
| 38 | Passkeys in the menu, no password needed right after sign-in | [Delivered 2027-01-01, syntax check only] |

Order now (owner, 2026-12-06): the backend phases go first (14, 15, 16, 17, 18, 19, 21). The UI phases 12, 13 and 20 wait until the owner asks, and they will fit Mode A into the existing screens (see docs/UI-REFERENCE.md), never redraw them. The product cannot launch before they are done.

"Done" means the owner committed it and reported CI. A delivered but uncommitted phase is [In progress].

## Audit 2026-12-05 (what exists, what is done, what is missing)

What exists and works in code (read, not run):
- Backend: Express 5 on Vercel (maxDuration 300 s), Neon, Drizzle, Inngest, Anthropic SDK, Lemon Squeezy, Sentry.
  6 blueprint kinds (website, automation, agent, app, website_app, web_platform) plus a legacy v1 blueprint. Tool schemas are derived from zod, with drift guards.
  Async generation with refund on failure, token wallet, token-based pricing at strict 2x, chat edit with Accept/Reject, check and fix,
  export (docs, ZIP, GitHub, Bitbucket), static Vercel preview of website blueprints, admin panel, helper chat, image reading, migrations record.
- Web frontend: Next.js 16, 5 test files (pure functions only, no component tests).
- Synkrave Mobile App: Expo 57 and React Native 0.86, caught up with web in Phase 5, CI is typecheck only.
- Tests: about 305 backend test cases (simple count), PGlite based.

Done: Phases 0 to 5 (with leftovers). Phase 6 steps 1, 2, 3 (code side) and 5 were delivered but their commit is not confirmed.

Missing for Mode A (all of it, for all four product types: website, mobile app, agent, automation): code generation, file storage, build or preview runtime, fix loop on code, deploy of real projects, pricing for builds, feature flags.

Weak points (critical):
1. Mode A is almost all new work. The blueprint system is not a code generator. Do not expect reuse beyond the client, the tool pattern, pricing, refunds and exports.
2. Cost risk is unmeasured. Only one model is runnable (config/models.ts, rates entered by the owner 2026-10-11). Code is far more tokens than a blueprint.
   Arithmetic from existing numbers: Starter is $9 for 300 credits, so one credit is $0.03, and the 2x rule means $1 of provider cost needs about 67 credits.
   As an example only (a GUESS, not a measurement): a build costing $1 would eat about a fifth of a Starter month. Phase 8 replaces the guess with a measurement.
3. models.ts names Fable 5.1. Newer models may exist. Phase 8 verifies current models, ids and rates before anything is priced. Not verified now.
4. Vercel functions cannot run `npm install` or `next build`. Server-side validation can only parse and check files. A real build needs a sandbox, GitHub Actions, or the customer's own Vercel.
5. Timeouts: one model call has 100 s and one retry. A multi-file site is many calls, so the pipeline must be many small Inngest steps. Streaming may be needed. Unknown until measured.
6. Database: `generation_history` and `projects.latest_blueprint` have CHECK constraints for blueprint shape and a 4,000 character prompt limit. File sets need new tables.
7. No feature-flag mechanism exists. Without it "behind a flag" is not possible yet. Phase 9 adds one.
8. Security: a live preview runs AI-written code. If it runs on the same site as the session cookie, generated scripts could reach the user's account.
   Preview must be on a separate origin or a sandboxed frame. Decide in phase 8, test in 11 and 17. Also: prompt injection through reference images and text.
9. My own sandbox has no internet and cannot install packages. Every phase I ship is "read only" until the owner's CI runs. This is the real limit on speed. Small phases and CI logs are the control.
10. Phases 10 to 17 are large. They probably will not each fit one reply. Per the rules I will say so BEFORE starting and propose a split. The total of 12 may grow.
11. The owner works from a phone. Phase 8 needs real runs. Proposal: a manual GitHub Actions workflow (tap "Run workflow") with a spend-limited API key as a repo secret, so nothing runs in Termux. Owner decides in phase 8.
12. UPDATE 2026-12-05: the owner's git output shows main and next-migration with the same newest commits, so this is probably solved (one confirm command left). The old text follows. The old branch problem was: `next-migration` was reported 1541 commits behind `main`, and production deploys from `main` fail until the merge. Building a huge feature on top of that is risky. Phase 7 should settle it first.
13. Old open items not forgotten: "PHP hacking news" (written nowhere), unconfirmed Phase 6 commits, Phase 2 step 4 live tests, Phase 4 step 6, Phase 5 step 8 phone test.

## Proposed phase list (adjusted after the audit)

The starting list had 12 phases. The owner then added agents and automations as complete builds, so it was 14 phases (7 to 20). On 2026-12-06 phase 11 was split because it did not fit one reply, so it is now 16 phases (7 to 22). Changes made, and why:
- Two phases for agents and automations (now 15 and 16), because they need their own generators and their own kind of preview.
- Phase 11 (generator, screens, preview) was split on 2026-12-06 into 11 (generator, backend), 12 (screens in both apps) and 13 (live preview). Every phase after that moved up by two. Nothing completed was renumbered.
- Phase 7 also decides the branch rule for later phases (point 12).
- Phase 8 also verifies models and rates, tests timeouts, and decides preview origin isolation (points 3, 5, 8). It also builds one sample agent project and one sample automation project, so their cost is measured too.
- Phase 9 also adds the feature flag and allowlist (point 7).
- Phase 14 gives BOTH Synkrave's web app and Synkrave Mobile App a first Mode A screen (describe, spec, start a build, progress, read the generated files) behind the flag (parity rule), so the owner can see output on his phone early. Phase 15 adds the live preview, phases 16 to 19 extend the same screens, phase 22 gives both apps the final polished screens.
- Mode A stays allowlist-only until phase 19, so no free user can spend Synkrave money.

### Phase 7: Close old Phase 6 leftovers
Goal: a clean, merged, live-checked base before any new feature.
Scope: confirm the Phase 6 commits; run the live-check table (docs/history/phase-6-step-3-verify-unverified.md); Anthropic funds check and one real generation per kind
(docs/history/phase-6-step-4-anthropic-funds.md); go-live checklist (phase-6-step-5); Phase 1 step 6 and the merge gate with option A or B (phase-6-step-6);
leftovers from Phase 2 step 4, Phase 4 step 6, Phase 5 step 8; the "PHP hacking news" question; set the branch rule for phases 8+.
Owner input: credit, A or B, the PHP point. Changes in code: expected none or tiny (fixes found by live checks).
Risk: depends on the owner, so it closes only when he reports results. Done when: merge verified on production and all live checks have a result.

### Phase 8: Cost and feasibility spike (no user-facing change)
Goal: real numbers and a preview decision.
Scope: measure tokens, cost (from models.ts rates), time and failures for ONE prompt to ONE working multi-file Next.js site and ONE working Expo app
(proposal: at least 3 runs each, because one run is not a measurement). Compare previews. Web: browser runtime, rented sandbox, static export. Mobile: Expo Snack,
react-native-web, Expo Go QR. For every option record price, limits, license and setup effort, VERIFIED from the provider's own pages (nothing assumed).
Also: verify current models and rates, test prompt caching, test one long call against the 100 s timeout, decide preview origin isolation,
compare "scaffold made by us, model writes only pages" against "model writes everything", check costs and terms of generated-app backend options (open decision above).
Output: a report with measured tables and a mobile verdict (deliver, change, or cut with reasons). Code: spike scripts only, outside the app, no route changes.
Owner input: credit and one repo secret if the GitHub Actions route is chosen. Done when: tables filled with measured data and the owner has the preview and mobile recommendation.

### Parity rule (owner 2026-12-06)
Every phase from 12 on that adds a screen changes `web-frontend/` AND `mobile-app/` in the same phase. This makes those phases larger than first planned, so splits are even more likely and will be announced before a phase starts.

### Phase 10 result (2026-12-06)
Delivered: build_jobs and build_files tables, plan, group, validate, repair and finish steps, Inngest function build-project, cost cap per job, repair cap, one active job per person, routes /api/build/start and /api/build/jobs/:id, generator interface and registry (no generator registered yet), model resolution for Mode A. Not delivered: any real generator (phases 11, 14, 15 and 16), credit charging (phase 19), preview, the Mode A screens. See docs/LATEST-PHASE.md.

### Phase 9 result (2026-12-06)
Delivered: short build spec (schema, tool, prompts for all six kinds), Mode A/B routing, switch plus allowlist (off by default), table build_specs, routes /api/build/route, /api/build/spec, /api/build/spec/:id. Mode B untouched and proven by a test. See docs/LATEST-PHASE.md.

### Phase 8 result (2026-12-06)
Delivered: verified prices and facts, preview comparison, provisional mobile verdict, spike scripts and a manual workflow. Not delivered: measured numbers (pending the owner's run). Phase 10 is gated on them. See docs/PHASE-8-FINDINGS.md.

### Phase 9: Platform-neutral build spec plus Mode A/B intent routing (flag)
Scope: zod schema for the short build spec (pages or screens, data types, key features, style hints, needs_backend; for agents also profile, tools, guardrails; for automations also triggers and steps; no platform words), a tool and prompt built with the
existing kind-tools pattern, a new route (the existing /api/generate stays untouched), Mode A/B routing (Mode A default, Mode B on explicit choice), feature flag and allowlist,
new table `build_specs` (additive, with DOWN section), reuse of the image reading and the voice text path. Decide prompt length for Mode A.
States the generated-app backend limit in the report if option A is chosen.
Tests: schema, routing, flag off means the new routes answer as if they do not exist, regression tests proving Mode B routes behave as before.
Touches existing files: env.ts (new env names), routes/index.ts (mount new router). Listed again in the phase plan. No auth, billing or webhook changes.

### Phase 10: Shared code generation pipeline (all four product types)
Scope: Inngest function for a build job in small steps (plan files, generate file groups, validate, store); validation without running a build (parse, imports, path safety, size caps,
banned patterns, no secrets); new tables for jobs and files; hard token cap per job; cap on fix attempts; retries only for non-model errors (same rule as runModelStep, so a paid call is never repeated by accident);
refund and failure handling copied in pattern from generation-job.ts; prompt caching; hook for a cheaper model (a second model entry only after the owner verifies its rates); status endpoint.
Runs with a stub generator in tests, no real model needed. Needs the owner's choice of generated-app backend first.
Risk: large. A split proposal is expected before starting.

### Phase 11: Next.js generator (backend), delivered 2026-12-06
Done: Synkrave writes the project files itself (package.json with the versions of the owner's own web app, config, layout, navigation, data shapes) and the model writes only the pages, in small groups. Prompts, a plan from the spec, checks for the mistakes that break `next build` or the "no backend" promise, a generator registered for target web, and an endpoint to read one generated file. No screens, no preview, nothing charged. Not done: any real run.

### Phase 12: Mode A screens, first version, in the web app and the Synkrave Mobile App
POSTPONED by the owner (2026-12-06). The first mockup was rejected and discarded. When the owner asks, this phase starts by looking at the real screens (docs/UI-REFERENCE.md) and proposing the smallest change that fits them.
Scope (to be redone against the real screens): the same flow in BOTH apps in the same phase (parity rule), behind the Mode A switch: describe the product (text, the existing voice and photo reading), see the short spec, start a build, watch progress (polls /api/build/jobs/:id), read the list of generated files and open one (read only), and for allowlisted testers the tokens and the cost so far. Every screen says "frontend only, sample data". Mockup first (rule 18). Risk: two apps, and the mobile app is only typechecked in CI, so each screen is read-only verified until the owner tries it.

### Phase 13: Live preview of generated websites, in both apps
Scope: a machine that runs `npm install` and `next build` on the files of a job (the rented sandbox from phase 8, Vercel Sandbox first candidate), the preview shown on a separate origin with no secrets, the mobile app showing it in its existing WebView, and build errors fed into the repair loop. Needs from the owner: Vercel Pro (Hobby is non-commercial), a token with sandbox rights, and a spending limit. This is also the first time generated code is really built.

### Phase 19 part 2 result (2026-12-09)
Delivered: charging for builds and chat fixes (reserve, settle, refund) behind MODE_A_CHARGING, off by default; ledger tables and SQL. Owner decisions were taken for him at his request and are listed in docs/LATEST-PHASE.md. The database money code and its tests did not run in the assistant's environment. Not done: charging for spec generation, removing the allowlist, any free tier.

### Phase 19 part 1 result (2026-12-08)
Delivered: pricing arithmetic, the admin cost view for the measurement run, and the ceilings route. Nobody is charged. Not built (on purpose): the charge ledger, reserve and refund, the MODE_A_CHARGING switch, removing the allowlist, the free tier. See docs/LATEST-PHASE.md.

### Phase 18 result (2026-12-08)
Delivered: ZIP, GitHub push and Vercel deploy of finished builds from their current files, environment variable list, cron warning. Secrets never pass through Synkrave. Provider facts checked against documentation. Not delivered: the buttons (phase 20). The routes and their tests did not run in the assistant's environment. See docs/LATEST-PHASE.md.

### Phase 17 result (2026-12-07)
Delivered: chat fixes on finished builds (edit operations on a stored file set, accept or reject, undo newest first, version history, caps, new table build_edits). The database code and its tests were not run in the assistant's environment. Not delivered: the chat box (phase 20), charging (phase 19). See docs/LATEST-PHASE.md.

### Phase 16 result (2026-12-07)
Delivered: the automation generator (Next.js project, trigger routes with secrets, fixed runner and four fixed connectors written by Synkrave, steps written by the model, checks), registered for target automation. Real sending only with AUTOMATION_LIVE=1. Not delivered: the dry-run preview inside Synkrave (needs the postponed screens). See docs/LATEST-PHASE.md.

### Phase 15 result (2026-12-07)
Delivered: the agent generator (Next.js chat project, fixed agent loop and route written by Synkrave, tools and sample knowledge written by the model, checks), registered for target agent. Tools in version 1 read sample data only (decision 10 proposal, owner may change). Not delivered: the test chat inside Synkrave (needs the postponed screens). See docs/LATEST-PHASE.md.

### Phase 14 result (2026-12-06)
Delivered: the Expo generator (scaffold, prompt, plan, checks), registered for target expo, and the website plus app wiring (two jobs from one spec). Not delivered: the preview of an Expo app (it needs the preview machine of phase 13 and the postponed screens). See docs/LATEST-PHASE.md.

### Phase 14: Expo mobile generator plus preview
The small Mode A screen in both apps learns to show the Expo preview. Same pipeline, Expo generators and the preview chosen in phase 8. Website plus App is the Next.js and Expo projects made from ONE spec (wiring, no new generator). Web Platform is the Next.js project with the backend option the owner chose (first version: sample data). If phase 8 said mobile must change, this phase follows the owner's decision recorded then.
Risk: very large, likely split.

### Phase 15: AI agent generator plus test chat preview
Goal: a complete, working agent project, not only a blueprint.
Scope: the generated agent project is code the customer owns: a TypeScript project with an API route and a simple chat page, the agent's system prompt, its tools and its guardrails from the spec.
It runs on the customer's own Vercel and calls the model with the customer's own API key (Synkrave never stores that key and does not host the agent; see open decision 9 in the brief).
Tools in the first version come from a small FIXED safe set decided in phases 8 and 9 (nothing invented now). Preview: a test chat inside Synkrave (web app and Synkrave Mobile App together) that runs the generated prompt with MOCKED tools, token-capped.
Validation: parse, tool schema check, guardrail checks (reuse the existing agent blueprint checks where they apply). Risks: prompt injection, secrets in code, cost of the test chat. Likely needs a split.

### Phase 16: AI automation generator plus dry-run preview
Goal: a complete, working automation project, not only a blueprint.
Scope: generated automation project the customer owns: triggers (webhook, schedule, event) and steps as real code, run on the customer's own accounts (which runner, plain Vercel cron plus route handlers or the customer's own Inngest, is decided in phase 8 with verified limits).
Integrations in the first version are a small FIXED list decided in phases 8 and 9 (open decision 10). Credentials are read from environment variables only, never written into code.
Preview: a dry run with sample trigger data and mocked connectors that shows each step's result, in the web app and the Synkrave Mobile App together. Reuses the existing automation checks (every step reachable, references exist). Likely needs a split.

### Phase 17: Chat-based fixes on generated code (web, mobile, agent, automation)
Scope: the chat box for fixes in both apps together, and edit by chat on a stored file set: the model sees the spec, a file list and only the files it needs, and returns file edits (same idea as the existing patch ops, not whole files);
Accept or Reject like the existing edit proposals (new table, the old one is blueprint-only); version history and undo; fix attempt cap; cheaper model for small edits; token cap per fix.

### Phase 18: GitHub push, Vercel deploy and ZIP export for all generated projects
Scope: export and deploy buttons in both apps together. Web projects get GitHub push and Vercel deploy; Expo projects get GitHub push and ZIP; agent and automation projects get GitHub push, ZIP and Vercel deploy with a clear list of environment variables the customer must set. Reuse github-push, git-connections, vercel-api, zip-writer and export-bundle. The Vercel step must deploy a real Next.js project on the customer's own Vercel (today it only uploads static HTML),
so this needs a plan for framework settings and build errors. Expo gets GitHub push and ZIP. App Store and Play Store publishing are out of scope.

### Phase 19: Credits and pricing from measured cost
Scope: price Mode A and fixes from phase 8 to 15 measurements using models.ts rates and the 2x rule; per-job cap in credits; Mode A free-tier rule; the Starter plan decision
(today Starter exists: $9, 300 credits, with Lemon Squeezy variant ids already configured, so a change also means Lemon Squeezy edits by the owner); admin view of cost per job; remove the allowlist.
Touches pricing, plans and possibly billing code. This is stated explicitly here and again in the phase plan.

### Phase 20: Mode A screens in the web app and in the Synkrave Mobile App
Scope: mode choice, build progress tracker, preview, chat fixes, export and deploy buttons, the "sample data" label if option A. Mockups first, owner approves, then code.
Mobile screens here are inside Synkrave's own app. The phone shows a preview of the GENERATED app, which is a different thing.

### Phase 21: Hardening and launch checklist
Scope: security review of the code generator (injection through text and images, malicious generated code, preview isolation, cost abuse, rate limits), load and failure tests, Sentry alerts,
a kill switch for Mode A, flag rollout plan, blocking dependency audit, final launch checklist.
Split (rule 16), agreed 2026-12-11:
- Part 1 [Done 2026-12-11, backend only]: pause switch that also stops running builds, daily spend caps per person and for everyone (from the database), Mode A burst limits, cleaning hidden characters from text, shared safety checks on generated code.
- Part 2 [Done 2026-12-11]: Sentry alerts, blocking dependency audit in CI, flag rollout plan, load and failure tests, final launch checklist. Preview isolation waits for phase 13 (no preview exists yet).

### Phase 22: Launch and first 100 customers plan
Scope: a plan document (positioning, channels, onboarding, support, cost watch, metrics, what to do when cost per customer is higher than planned). Any number in it is marked as a guess unless measured.

## Rules that stay across phases

- Mode B routes, tables and behaviour do not change. Tests prove it.
- Each phase lists, BEFORE it changes them, every existing file it touches.
- Every phase report: built, tested, NOT tested, open problems.

---

# Archive: old roadmap, Phases 0 to 6 (kept as written, superseded where it conflicts with the text above)

The old text said that real source code generation is out of scope. That is no longer true. The product decisions in docs/PROJECT-BRIEF.md replace it.

## Synkrave Roadmap

Written 2026-11-12 after a read-only audit of the project ZIP (Synkrave_com-main__2_.zip).
Nothing was run or typechecked during the audit. Everything below was read from the code.

Work branch: `next-migration` (all phases). `main` is production and stays untouched until the merge gate at the end of Phase 6.

## Goal of THIS roadmap (Phases 0 to 6)

Make the current schema/blueprint system solid, modern and ready to grow.
Out of scope here: building real source code, sandbox build workers, agent or automation runtimes.
They are not planned in this roadmap. The owner decides what comes after Phase 6.

## Folder names (decided 2026-11-12)

| Today        | After Phase 3     | What it is                                   |
|--------------|-------------------|----------------------------------------------|
| `backend`    | `backend`         | Express API (Vercel, Inngest, Neon)          |
| `web`        | `web-frontend`    | Next.js website (synkrave.com)               |
| `frontend`   | `mobile-app`      | Expo / React Native app (kept, NOT deleted)  |

## Architecture decisions on the owner's module ideas (2026-11-12)

| Idea                    | Decision                                                                 |
|-------------------------|--------------------------------------------------------------------------|
| Database folder         | No. Stays inside `backend` (only the backend uses it).                   |
| Shared folder           | Yes. Phase 4 step 5 (spike first, fallback defined).                     |
| Schema engine           | Already exists in `backend/src/db/schema`. Moves into Shared with it.    |
| AI generation engine    | No separate folder. Stays in backend (lib/anthropic, kind-prompts).      |
| Templates               | Blueprint starter templates stay in `backend/src/config/template-data`.  |
| AI agents / automation engine | Not now. Today they are blueprints and docs only.                  |
| Website / mobile generation | Not separate folders. Each is a blueprint kind inside the backend.   |
| Code generation, build and deploy engines | Out of scope for this roadmap.                         |
| Testing infrastructure  | Not a folder. CI and tests inside each project (Phase 1).                |
| Monorepo                | No workspaces yet. Revisit only if the Shared spike needs them.          |

## Progress tracker (update after every step)

Status values: [Pending] [In progress] [Done]

| Phase | Name                                   | Steps | Done | Status        |
|-------|----------------------------------------|-------|------|---------------|
| 0     | Planning documents                     | 2     | 2    | [Done]        |
| 1     | Safety net (CI and security checks)    | 7     | 6    | [Done] (step 6 postponed to Phase 6) |
| 2     | Express 4 to Express 5 (backend)       | 6     | 5    | [Done] (step 4 leftovers before Phase 6) |
| 3     | Folder rename                          | 5     | 5    | [Done]        |
| 4     | Schema system upgrade                  | 6     | 5    | [Done] (step 6 needs Anthropic credit, before Phase 6) |
| 5     | Mobile app catches up with web         | 8     | 7    | [In progress] (step 8: phone test left) |
| 6     | Hardening, cleanup, go live            | 6     | 0    | [Pending]     |
|       | Total                                  | 40    | 30   |               |

"Done" counts only steps the owner has committed. A step that is delivered but not yet committed is not counted.
Step counts can change if a step is added or split. Then update this table and say so in docs/history. (Phase 1 went from 6 to 7 steps on 2026-11-12.)

## Phase 0: Planning documents

1. [Done] Write docs/ROADMAP.md, docs/PROJECT-BRIEF.md, docs/history/ (this step).
2. [Done] Owner commits these to branch `next-migration`.

## Phase 1: Safety net (CI and security checks)

Why first: every later phase changes code. CI must catch mistakes before they reach production.
Today: backend CI has tests (about 260) and typecheck, no lint. Web CI has lint, typecheck, build,
no tests. Mobile has no CI. Nothing checks dependencies for known security problems.

1. [Done] Add Dependabot config (.github/dependabot.yml) for backend, web, mobile. GitHub reads it only from `main`, so it starts working at the Phase 6 merge. Mobile gets security updates only (Expo packages must match the SDK).
2. [Done] Add `npm audit` (high severity, production deps) as a separate non-blocking job in backend and web CI. Later we make it blocking.
3. [Done] Add mobile CI workflow `.github/workflows/mobile-tests.yml` (typecheck only for now). First run may be red because mobile type errors were never checked. Fixing them is part of step 7.
4. [Done] Add Vitest to web and a first set of 49 tests for pure functions (blueprint-diff, blueprint-check, blueprint-view, plan-cta). `npm test` runs in web CI. React components are not tested yet.
5. [Done] Add backend lint (ESLint with typescript-eslint, focus on forgotten and misused promises) as a separate NON-blocking CI job. It has never run on this code, so the first run only shows the number of findings. Decision later: fix and make blocking, or keep as a warning.
6. [Postponed to Phase 6 merge gate, owner decision 2026-11-13] (new step) Rebuild branch `next-migration` from current `main`. Reason: GitHub shows next-migration is 5 commits ahead and 1541 commits behind main, and it holds a stale workflow `frontend-tests` that is not in the project ZIP. A later merge into main would conflict. Owner steps (needs approval, it deletes a branch): delete next-migration, create it again from main, upload the files that differ from main (list in docs/LATEST-STEP.md after this step), delete the stray MANIFEST file at the repo root.
7. [Done] Verify CI on `next-migration`: frontend TypeScript errors fixed in 4 files and all workflows hardened. Owner committed it (41aaad3). GitHub runs seen green: backend-tests #117, mobile-tests #2, frontend-tests #3 (a stale leftover workflow, see docs/history). web-tests not seen in the screenshot. Still unknown: audit and lint job results.

## Phase 2: Express 4 to Express 5 (backend)

Audit result (read only): low risk. No wildcard routes, no app.del, no req.param, no
res.send(number). req.query is only read. asyncHandler already forwards errors. Node 22 is fine.
Places that need real testing: Inngest express adapter, Lemon Squeezy webhook (express.raw),
Vercel Express preset, @types/express 5 (new typecheck errors are expected).
Note: the old app.ts comment named a package.json "overrides" for body-parser that did not exist. Step 5 adds a real one (^2.4.0), because the CVE-2026-111181 fix is in body-parser 2.4.0.

1. [Done, commit bb9d039, CI green] Change express and @types/express versions in backend/package.json (lockfile is refreshed by CI).
2. [Done] Fix typecheck errors from CI. CI showed none (backend-tests #118 green), nothing to fix.
3. [Done] Fix test failures from CI. CI showed none, nothing to fix.
4. [Partly done, rest postponed by owner 2026-11-13] Preview deploy: API health OK and email sign in OK. Still to test later: generate (async) and edit preview (needs Anthropic balance), Lemon Squeezy webhook (not set up yet), Inngest sync. Run these before the final merge (Phase 6).
5. [Done, commit 3ea03c9, CI green] Update stale comments (app.ts body-parser note, asyncHandler note, PROJECT-BRIEF) and add a body-parser "overrides" (^2.4.0) so the CVE fix is guaranteed.
6. [Delivered, docs only, no dependency was changed] Review web and mobile dependencies (no Express there, only version health). Result is in docs/LATEST-STEP.md.

## Phase 3: Folder rename

Why a separate phase: a rename touches Vercel settings and CI paths. One big change at a time.

1. [Done] Rename `web` to `web-frontend` (files move; ZIP method). Update web CI paths, web README and .github/dependabot.yml directories. Mobile CI paths too (mobile-tests.yml).
2. [Done, by the owner] Owner changes Vercel project synkrave-web: Root Directory to `web-frontend`.
3. [Done] Rename `frontend` to `mobile-app`. Update its vercel.json notes and any docs.
4. [Done inside steps 1 and 3] Update .github workflows (paths and working-directory).
5. [Done] Verify: CI green, preview deploy works, www.synkrave.com unaffected (still on main).

## Phase 4: Schema system upgrade

Why before mobile: mobile should be built once, against the final schema.

1. [Done: owner chose option B on 2026-11-14] Website blueprint gap: the `website` kind has pages, sections, forms but NO data model, login or API. (`website_app` already exists but always includes a mobile app.) Decision: a NEW kind `web_platform`, details in docs/LATEST-STEP.md.
   App blueprint has models and endpoints. Decide and design how website gets data and auth
   (new optional part or new schema version). Mockup or written design first, owner approves.
2. [Done, commit 147bee0, backend-tests #121 green] Implement the approved schema change in backend (schema, prompts, validation, patch layer, export docs).
3. [Done, commit c4bcfdf, web-tests #420 green. Owner approved the mockup] Implement matching web screens and checks.
4. [Done, commit 3a5bed2, backend-tests #122 green] Migrations record: a `schema_migrations` table and a small runner script, so we know which SQL ran.
5. [Done as option B, commit c4bcfdf, web-tests #420 green] Shared folder (owner's idea, accepted; on 2026-11-14 the owner chose the fallback: two copies plus a test that compares them, see web-frontend/tests/kind-drift.test.ts): one place for the blueprint zod schemas and API types,
   used by backend, web-frontend and later mobile-app. Today web-frontend/lib/blueprint-check.ts copies
   backend blueprint-health.ts logic and web types are written by hand, so they can drift apart.
   Start with a small spike: move ONE schema file and the API types, import them from backend and
   web-frontend, and check CI and Vercel preview builds for both. Real risks: Vercel Root Directory
   (needs "include files outside Root Directory"), npm workspaces and lockfile refresh in CI,
   backend is CommonJS and web is ESM/Next. If the spike breaks Vercel or CI, fall back: keep two
   copies and add a test that compares them. Owner approves before the full move.
6. [Postponed by the owner: no Anthropic credit] Verify: CI green (done), one real generation per kind (needs Anthropic credit, owner decides when; before Phase 6).

## Phase 5: Mobile app catches up with web

Audit result: mobile has none of these (0 files): website+app kind, auto-detect, edit preview
(Accept/Reject), fix preview, read images, async generate (/start + status), git push screens
(partly), Vercel preview (partly). Mobile also uses TypeScript 6.0 while the rest uses 5.9.
Mobile must match web in features, but with a mobile-friendly layout.

1. [Done, owner approved the mockups 2026-11-14] Plan screen by screen (what web has, how it looks on a phone). Mockups first, owner approves.
2. [Done, CI green 2026-11-15] Align shared API layer (types, async generate, error handling).
3. [Done, CI green 2026-11-15] Home: kinds, auto-detect, images, background generation.
4. [Done, CI green 2026-11-15] Project screen: tabs, chat edit with preview Accept/Reject.
5. [Done, CI green 2026-11-15] Check and Fix (preview), Git push, Vercel preview.
6. [Done, CI green 2026-11-15] Account, plans, admin parity check.
7. [Done, owner chose option 1 on 2026-11-15: leave versions as they are, no code changed: docs/history/phase-5-step-7-typescript.md] TypeScript version alignment.
8. [Partly done 2026-11-15] Verify: mobile CI green (done: mobile-tests #7 and web-tests #421 green on commit 478f79b), test on a real phone (owner, left; generation and edit need Anthropic credit).

## Phase 6: Hardening, cleanup, go live

1. [Delivered 2026-11-15, review only, no code changed, waiting for commit] Security review (auth, CORS, rate limits, secrets, webhook, image upload limits, the PHP hacking news point the owner mentioned). Result: docs/history/phase-6-step-1-security-review.md
2. [Delivered 2026-11-15, waiting for commit] Cleanup: web diagnostics folder, unused files, test routes, deploy hooks (only when site is final). Result: docs/history/phase-6-step-2-cleanup.md
3. [Delivered 2026-11-15, code side only, waiting for commit] Check the unverified items list (helper chat, mic, edit by chat, Check and fix, Preview, Git push). Live checks left. Result: docs/history/phase-6-step-3-verify-unverified.md
4. [Postponed by owner 2026-11-15: no Anthropic credit] Anthropic funds step, real generation test per kind. Plan: docs/history/phase-6-step-4-anthropic-funds.md
5. [Delivered 2026-11-15 as a checklist, waiting for commit; owner ticks it] Go live checklist (env variables, Sentry, Inngest keys, Neon production, Lemon Squeezy). Result: docs/history/phase-6-step-5-go-live-checklist.md
6. [Plan only, needs owner "yes"] Merge gate: next-migration must be up to date with `main` (see Phase 1 step 6). Owner approves, merge `next-migration` into `main`, verify production. Plan: docs/history/phase-6-step-6-merge-gate-plan.md
