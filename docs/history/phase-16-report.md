# LATEST PHASE (read this first): Phase 16

Status: delivered 2026-12-07. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No screen of the owner's apps was touched (rule 19).

Phase 16 was planned as "AI automation generator plus dry-run preview". The preview inside Synkrave needs the postponed screens, so this phase is the generator. The previous report is in `docs/history/phase-15-report.md`.

## Existing files touched (listed as the rules ask)
- `backend/src/codegen/generators/index.ts` (made in phase 11): registers the automation generator.
- `backend/tests/lib/expo-generator.test.ts` and `backend/tests/lib/agent-generator.test.ts`: one assertion each (automation is now registered).
- `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`: status, rule 6 (no separate MANIFEST file any more, owner's wish), log.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, every existing route and table, the web app, the Synkrave Mobile App, the migration files, every package-lock.json.

## What a generated automation project is
A Next.js project the customer owns, run on the customer's own Vercel with the customer's own keys (open decision 9: Synkrave does not run automations). One route per trigger, a fixed workflow runner, four fixed connectors, a status page. The model writes ONE file, `lib/steps.ts`, so an automation costs one small model call (a guess, not measured). Everything that protects the customer is fixed code written by Synkrave.

## Decision 10 for automations (owner said "make it real, start")
The owner asked for real integrations, not demos. Version 1 has four fixed connectors that need no OAuth (the owner did not pick from my list of four, so I took all four):
- `http`: an https request, only to hosts the customer lists in `HTTP_ALLOWED_HOSTS` (empty means none). No IP addresses, no localhost or private names, no user:password in the address, redirects count as failure.
- `slack`: Slack incoming webhook. Text is escaped so it cannot ping a whole channel.
- `discord`: Discord webhook, mentions switched off, cut to the limit.
- `email`: through the customer's own Resend account.
Services outside this list (Google Sheets, Notion, Gmail and so on) get a step that returns "skipped" and says plainly it is not supported. It never pretends.

Real sending is on only when the customer sets `AUTOMATION_LIVE=1`. Until then every step runs but each connector only reports what it WOULD send (dry run). I chose this safe default so a first deploy cannot spam anyone. It is one environment variable. If the owner wants live by default, say so and it is a one-line change.

## Built (backend/src/codegen/generators/)
- `automation-cron.ts`: turns schedule text into a cron expression (every N minutes or hours, hourly, daily, weekdays, a weekday, a raw five-field cron). Anything it cannot read gets 09:00 UTC and is marked not exact, and the generated README says "check this line in vercel.json".
- `automation-names.ts`: routes per trigger (an event trigger is delivered like a webhook), step list, which connector a step needs.
- `automation-runtime.ts`: the fixed types, connectors and workflow runner (20 s limit per step, outputs clipped, stops at the first failure, never throws).
- `automation-web.ts`: the trigger routes and the status page. A webhook route needs the secret `WEBHOOK_SECRET` in the header `x-webhook-secret` (compared in constant time, body limit 100,000 characters). A schedule route needs `CRON_SECRET` as a bearer token. With no secret set a route refuses to run. `?dryRun=1` forces a dry run.
- `automation-scaffold.ts`: package.json, tsconfig, `.env.example` (all values empty), README (dry run, secrets, env table, connectors, warnings), config, layout, `vercel.json` (only when there is a schedule trigger).
- `automation-prompt.ts`, `automation-plan.ts`: the fixed rules for the model and the one group it writes.
- `automation-validate.ts`: checks on `lib/steps.ts` only: one allowed import, no direct network, no environment, no eval, no timers, every spec step present. Warnings (no paid repair): a service step not skipped, a connector not used, an extra step.
- `automation.ts`, `index.ts`: the generator for target `automation`. `/api/build/start` now works for all four targets.
- Tests: `tests/lib/automation-generator.test.ts` (40).
- No database change, no SQL, no new env names for Synkrave.

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler and zod): the 40 new tests, plus agent (31), Expo (23), build spec (19) and pipeline (26) tests, all passed. The 40 include running the GENERATED connectors, runner and routes in a vm with a fake fetch: dry run sends nothing, live sends, Slack and Discord safety, the host allowlist and every blocked address form, status-only error messages, the Resend request shape, step order and failure, secrets and body limit on routes.
- RAN: a full generated automation project (scaffold plus a hand-written `lib/steps.ts`) passed `tsc` in strict mode. React and Next types were not available offline, so small stand-ins were used for them.
- RAN: strict typecheck of the new modules and the new test file: no errors except the missing vitest types of the stand-in.

## NOT tested
- That `npm install`, `next build` or Vercel accept the project. Nothing was installed or built.
- That Vercel cron calls the routes as the README says, and what its limits are on each plan (the pages disagreed, see PHASE-8-FINDINGS.md). The README tells the customer to check Vercel's current documentation. That Vercel sends `CRON_SECRET` as a bearer token is from memory, not checked.
- The Resend request (address, headers, body) is from memory of Resend's API, NOT checked against its current documentation. The generated README says so. Slack and Discord webhook formats are the long-standing ones, also not checked live.
- No connector ever sent a real message. Real use is the first real test.
- That the real model follows the rules in `lib/steps.ts` (never called).
- Pipeline database and route code for the automation target: read only. CI is the first run. If CI fails, send me the file name first.
- Tests that need drizzle or express: not run here.

## Open problems
- Nobody has built or run a generated automation yet.
- The host allowlist checks names, not where a name points (a name that resolves to a private address is not caught). It is the customer's own list.
- A trigger called twice runs twice. No duplicate removal, no retries, no run history.
- Vercel function time limits apply to a run (the route sets 60 s). A long automation needs a different runner, a later decision.
- Schedule times are UTC.
- No dry-run preview inside Synkrave (needs the postponed screens and credit rules).
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses.

Phase 16 complete. Write next for phase 17.
