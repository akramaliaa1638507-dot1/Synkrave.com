# LATEST PHASE (read this first): Phase 21, part 1 (Mode A protection, backend only)

Status: delivered 2026-12-11. Backend only. No new table, no SQL, no screen changed. Everything sits behind the existing Mode A switch and allowlist, so nothing changes for normal users and Mode B is untouched.

The UI phases (12, 13, 20, including the mobile app part of 12) stay postponed by the owner (rule 19) and are not a next step. The previous report is in `docs/history/phase-12-and-20-web-report.md`; its open problems still hold (screens never opened in a browser, charging SQL and CI still owner actions).

Phase 21 was split (rule 16). Part 2 is: Sentry alerts, blocking dependency audit in CI, flag rollout plan, load and failure tests, final launch checklist. Preview isolation cannot be checked until phase 13 exists.

## What was built

1. **Pause switch** `MODE_A_PAUSED=1`. New specs, new builds and new fixes answer 503 "Building is paused for a short while. Your projects are safe." A build that is already running stops before its next model call (plan, group or repair step), is marked failed with `mode_a_stopped`, and its reserved credits go back through the normal fail path. Reading, downloading, pushing and deploying finished builds keep working. `MODE_A_ENABLED` off still works as the hard switch, and now also stops running builds.
2. **Daily spend caps, from the database.** Before a new spec, build or fix starts, the backend adds up what Mode A spent in the last 24 hours (builds, fixes, specs; upper bounds). A run whose worst case could pass a cap is refused:
   - per person `MODE_A_DAILY_USER_CAP_USD`, default 10: answer 429 `daily_limit`
   - everyone together `MODE_A_DAILY_TOTAL_CAP_USD`, default 50: answer 503 `busy_today`, plus an `ALERT` line in the logs
   - if the database cannot be read, the run is refused (no check, no spending)
   These hold across all Vercel instances, unlike the in-memory rate limits. Both defaults are guesses.
3. **Mode A burst limits** with their own counters (before, Mode A shared one counter with Mode B generation): `MODE_A_SPEC_LIMIT` 20 per hour, `MODE_A_START_LIMIT` 6 per hour, `MODE_A_FIX_LIMIT` 30 per hour. Guesses, per instance like every existing limiter.
4. **Hidden text removed from people's text.** Prompts and fix instructions lose invisible characters before they reach the model: direction overrides ("Trojan Source"), zero width spaces, invisible tag characters, control characters. Emoji and Urdu joiners are kept. Text read from photos goes through the same path, because it becomes the prompt.
5. **Safety checks on all generated code** (every target, builds, repairs and chat fixes). Errors: hidden characters, scripts loaded from another site, hidden connections (sendBeacon, WebSocket, EventSource), cookie access, encoded code (atob, fromCharCode, long escaped or base64 text), coin miners. Warning only: sending the visitor to another site by code. An error makes the pipeline ask the model to fix it; if it cannot, the build fails and is not charged. Checked against the files Synkrave writes itself for all four targets: none trips.

## Files
New: `backend/src/codegen/guard.ts`, `guard-gates.ts`, `spend-store.ts`, `code-safety.ts`. Tests: `backend/tests/lib/mode-a-guard.test.ts`, `tests/lib/code-safety.test.ts`, `tests/db/mode-a-guard-routes.test.ts`.

Existing files touched (listed as the rules ask):
- `backend/src/routes/build.ts`: three gates on `/build/spec` and `/build/start`, prompt cleaning.
- `backend/src/routes/buildEdits.ts`: the same gates on the fix route, instruction cleaning.
- `backend/src/codegen/build-inngest.ts`: the stop check before each model step.
- `backend/src/codegen/validate-files.ts`: one call to the new safety checks.
- `backend/.env.example`: the six new optional names.
- Docs: this file, `PROJECT-BRIEF.md` (log, env names), `ROADMAP.md` (tracker and split).

## Your steps
Nothing is required. To use it:
1. Push and let CI run (backend-tests). Tell me if anything is red.
2. Optional, in Vercel backend settings: set the caps you want, for example `MODE_A_DAILY_TOTAL_CAP_USD` to what you can afford to lose in one day. Redeploy after a change.
3. Emergency: set `MODE_A_PAUSED=1` and redeploy. Remove it and redeploy to resume.

## Tested
- RAN in the assistant's sandbox (a stand-in for vitest, the real TypeScript compiler and zod): 12 tests of `mode-a-guard.test.ts`, 14 tests of `code-safety.test.ts` (including that all four scaffolds pass the new checks). All earlier pure suites still pass after the change: web 28, Expo 23, agent 31, automation 40, pipeline 26, chat fixes 25, build spec 19.
- RAN: TypeScript check of every new and changed file. The only messages were caused by missing packages here (Express and drizzle types), none pointed at these files' logic.
- NOT RUN: `tests/db/mode-a-guard-routes.test.ts` (pause answers, the caps, the 24 hour sums) and every route and database path. They need the test database in CI. Nothing called a model.

## Open problems
- Both daily cap defaults and the burst limits are guesses. Phase 8 measurements are still missing.
- The safety checks read text. Code built to dodge them on purpose can get through. The strong layer is running code in isolation, which needs phase 13.
- The everyone total reads the last day of three tables without a created_at index. Fine now; at large volume it needs an index (a small SQL file, later).
- A stop takes effect at the next model step, so a step already running (up to about 4 minutes) still finishes and is paid for.
- The web app shows the new messages as normal error text. Nothing in either app shows "paused" ahead of time.

Phase 21, part 1 complete. Next: phase 21 part 2.
