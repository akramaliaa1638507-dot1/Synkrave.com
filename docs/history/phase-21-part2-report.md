# LATEST PHASE (read this first): Phase 21, part 2 (alerts, blocking audit, load check, rollout plan)

Status: delivered 2026-12-11. Backend, CI and docs. No table, no SQL, no screen changed. Mode A stays off and behind its switches; nothing changes for normal users. Part 1 report: `docs/history/phase-21-part1-report.md`. UI phases 12, 13 and 20 stay postponed by the owner (rule 19).

## What was built
1. **Mode A alerts** (`backend/src/lib/mode-a-alerts.ts`). One log line starting with `[mode-a-alert]` (in Vercel logs even without Sentry) and, when `SENTRY_DSN` is set, one Sentry event, for:
   - `build_failed`: every failed build except a deliberate pause (warning when the model's files failed the checks, error otherwise)
   - `build_stuck`: builds that never finished and were closed by the stale sweep
   - `daily_total_cap`: everyone is blocked for the day
   - `spend_check_unavailable`: the database could not be read for the spend check
   Only ids, codes and counts are sent, each cut to 100 characters. Never a prompt, file, email or token. An alert can never break a build or a response.
2. **Dependency audit is now blocking** in backend-tests and web-tests: a high or critical known security problem in a production package makes CI red. The mobile app has no audit job (unchanged).
3. **Free load and failure check**: workflow `load-check` (Actions tab, Run workflow) and `backend/scripts/load-check.mjs`. About 400 light requests: health under load, database under load, Mode A hidden from strangers (401 or 404), sign-in rate limit meets a 429. No model call, no sign-in, no secret. Request counts are capped so a typo cannot flood the site. Thresholds are guesses.
4. **Rollout to everyone**: `MODE_A_ALLOWLIST=*` lets every signed-in person use Mode A, but only while `MODE_A_CHARGING=1`. With charging off, `*` is ignored, so Mode A cannot open to everyone for free by mistake.
5. **`docs/LAUNCH-CHECKLIST.md`**: emergency steps, stages 0 to 4 (testers free, alerts, charging for testers, a few customers, everyone), the Sentry alert rules to create, and the honest list of gaps at launch.

## Files
New: `backend/src/lib/mode-a-alerts.ts`, `backend/scripts/load-check.mjs`, `.github/workflows/load-check.yml`, `docs/LAUNCH-CHECKLIST.md`, tests `backend/tests/lib/mode-a-rollout.test.ts`, `tests/lib/load-check.test.ts`.

Existing files touched:
- `backend/src/codegen/flags.ts`: the `*` entry.
- `backend/src/codegen/build-inngest.ts`: one `report` step after a failed build.
- `backend/src/codegen/guard-gates.ts`: the two console lines became alerts.
- `backend/src/routes/build.ts`: the stale sweep now alerts when it closes a build.
- `.github/workflows/backend-tests.yml`, `web-tests.yml`: `continue-on-error` removed from `audit`.
- `backend/.env.example`, `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`.

## Your steps
1. Push and watch CI. If the `audit` job is red, send me its log: it names the package.
2. Run `load-check` once from the Actions tab (free). Send me the result lines.
3. Follow `docs/LAUNCH-CHECKLIST.md` stage 0 and 1 when you are ready. Nothing else is required now.

## Tested
- RAN in the assistant's sandbox (vitest stand-in, real TypeScript compiler): `mode-a-rollout` 7 tests, `load-check` 9 tests (including two end-to-end runs against a small local server: one healthy, one broken), and part 1's `mode-a-guard` 12 and `code-safety` 14 again. Earlier pure suites still pass: web 28, Expo 23, agent 31, automation 40, pipeline 26, chat fixes 25, build spec 19, Mode A flags 6.
- RAN: the load-check script by hand against a local fake server: all four lines PASS, exit 0.
- RAN: TypeScript check of the changed source files; only messages came from packages missing here.

## NOT tested
- Real Sentry delivery (a stand-in replaced `@sentry/node`). Check the first real event in Sentry.
- The `report` step inside Inngest and every database and route path: CI only.
- Whether the audit is clean today. If it is not, CI turns red on the next push. That is the point, but it may surprise you.
- The load check against the real site (no network here).

## Open problems
- Alert thresholds in the checklist (3 failed builds per hour, 1 in 5 failure rate) are guesses.
- The sign-in limit counts per instance, so the load check may show WARN on Vercel. That is known, not a new bug.
- The audit job runs on every push; a new advisory for an existing package can turn CI red without any change from us.
- ROADMAP.md says the product cannot launch before the UI phases are done. That stays your decision (checklist, stage 4).

Phase 21 complete. Write next for phase 22.
