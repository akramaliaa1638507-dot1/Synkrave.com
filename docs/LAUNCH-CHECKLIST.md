# Mode A launch checklist and rollout plan (phase 21, part 2)

Mode A = "build a whole project" (website, app, agent, automation). It is off today. This file says how to open it step by step, and what must be true before each step. Tick a box only when it is really done. Owner = you, Assistant = me.

Every switch below is a backend environment variable in Vercel (project synkrave-backend-engine). A change applies after a redeploy.

## Emergency (any stage)
1. Set `MODE_A_PAUSED=1` and redeploy. New builds, specs and fixes stop at once; running builds stop at their next step and their credits go back. Finished builds stay readable.
2. Harder: set `MODE_A_ENABLED=0` and redeploy. Mode A disappears completely.
3. Remove the variable (or set it back) and redeploy to resume.

## Stage 0: before anything (testers only, free)
Switches: `MODE_A_ENABLED=1`, `MODE_A_ALLOWLIST=<your email>`, `MODE_A_CHARGING` not set.

- [ ] Owner: run the four table files in Neon, in order: `2026-12-06_build_specs.sql`, `2026-12-06_build_jobs.sql`, `2026-12-07_build_edits.sql`, `2026-12-08_build_charges.sql` (each file says how).
- [ ] Owner: Anthropic credit added (decision 1).
- [ ] Owner: CI green on main for backend-tests and web-tests, including the now blocking `audit` jobs.
- [ ] Owner: open the web app, make one website build, one fix, one export. Tell me what looks wrong (the screens were never opened in a browser).
- [ ] Owner: run the `load-check` workflow once (Actions tab, free). All lines PASS or WARN.
- [ ] Owner: pause drill. Start a build, set `MODE_A_PAUSED=1`, redeploy, check the build stops and shows failed. Remove the pause.

## Stage 1: alerts on (still testers only)
- [ ] Owner: `SENTRY_DSN` set in the backend (it may already be).
- [ ] Owner: in Sentry, Alerts, create these issue alerts (filter by tag `mode_a_alert`), sent to your email:
  - `daily_total_cap`: alert on every event (everyone is blocked).
  - `spend_check_unavailable`: alert on every event (the database is not answering).
  - `build_stuck`: alert on every event (a build never finished).
  - `build_failed` with level error: alert when more than 3 events in 1 hour (a guess; raise it once you see normal numbers).
- [ ] Owner: read Vercel logs once for lines starting with `[mode-a-alert]`. They appear even without Sentry.

## Stage 2: charging on, testers only
Switches: add `MODE_A_CHARGING=1`.

- [ ] Owner: decision 11 done: website and backend moved from Vercel Hobby (non-commercial only) to Pro BEFORE charging anyone.
- [ ] Owner: one real charge check: buy a small credit pack, make one build, check the balance went down by the shown amount, and a failed build gave credits back.
- [ ] Owner: set caps you can afford: `MODE_A_DAILY_TOTAL_CAP_USD` (default 50) and `MODE_A_DAILY_USER_CAP_USD` (default 10). Both defaults are guesses.
- [ ] Assistant + Owner: phase 8 measurement run (decision 12), so the job cost cap and prices stop being guesses. Not a hard blocker, but prices may lose money until it is done.

## Stage 3: a few real customers
Switches: add their emails to `MODE_A_ALLOWLIST` (comma separated), 5 to 20 people.

- [ ] One week with no `daily_total_cap`, `build_stuck` or `spend_check_unavailable` alert.
- [ ] Fewer than about 1 in 5 builds failed (Sentry `build_failed` count against builds made; a guess, judge it yourself).
- [ ] No complaint about wrong charges.

## Stage 4: everyone
Switches: `MODE_A_ALLOWLIST=*` (you can keep named emails next to it). `*` only works while `MODE_A_CHARGING=1`; with charging off it is ignored, so Mode A can never open to everyone for free by mistake.

- [ ] Everything above ticked.
- [ ] Your call: ROADMAP.md says the product cannot launch before the UI phases (12, 13, 20) are done. They stay postponed until you ask. Before stage 4, either ask for them or change that line.
- [ ] Caps raised to match real demand, and you are fine losing the total cap in one bad day.
- [ ] Run `load-check` again on the day you open it.
- [ ] Known gaps you accept (below), or ask me to close them first.

## Known gaps at launch (honest list)
1. No preview of a built project yet (phase 13, postponed by you). People see code and can export or deploy, not a live preview.
2. The safety checks on generated code read text; code written to dodge them can get through. Running code in isolation (phase 13) is the strong layer.
3. Burst rate limits count per server instance; the daily spend caps (database) are the real cap.
4. Most limits and both caps are guesses until the phase 8 measurement runs.
5. The mobile app has no build screens (postponed by you).
6. Lint in CI is still not blocking (it has never been cleaned up).

## If the dependency audit turns CI red
That means a known high or critical security problem in a package. First try the `fix-dependencies` workflow (Actions tab, Run workflow): it fixes what it can on a new branch and prints a link; open it, create the pull request, merge only when all tests are green. If it says something is still left, send me that log. Only in a real emergency, put `continue-on-error: true` back on that job and write the reason here.
