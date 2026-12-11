# LATEST PHASE (read this first): Phase 19, part 2 of 2

Status: delivered 2026-12-09. Backend only. Behind TWO switches that are both OFF by default: Mode A itself (`MODE_A_ENABLED` plus the tester allowlist) and the new charging switch (`MODE_A_CHARGING`). With both off nothing a user sees has changed and nobody is charged. No screen of the owner's apps was touched (rule 19).

The previous report is in `docs/history/phase-19-part1-report.md`.

## Owner action needed before charging can ever be turned on
New tables: run `backend/manual-sql/2026-12-08_build_charges.sql` in Neon, one statement at a time, like the earlier ones (build_jobs and token_grants must exist first). The phase 17 SQL (build_edits) is also still waiting. Running the files changes nothing for anyone: nothing writes to the tables until `MODE_A_CHARGING=1`.

## Decisions I took on the owner's behalf (he asked me to choose; each can be changed)
1. Builds and fixes draw from the SAME credit wallet as everything else (same grants, oldest first). No separate Mode A balance.
2. No new plan. Who may use Mode A is still decided by the allowlist. Opening it to everyone, and any free-tier rule for it, is NOT part of this phase and needs the measured costs first.
3. Tester accounts PAY once charging is on (so the measurement is realistic). An admin can give any account more credits with the existing admin grant tool.
4. A build that FAILS is refunded in full (the person never pays for our failure). A chat fix that gave nothing usable is refunded in full. A proposal the person received keeps its real cost, even if they reject it. The provider cost of failures stays on our books and shows in the admin cost view.
5. Chat fixes: Accept, Reject and Undo are free. Only asking for a proposal costs.
6. Spec generation (the first AI call that turns the description into a spec) is still NOT charged. It is small and recorded with its tokens, but it is an open gap (below).

## How charging works (only when MODE_A_CHARGING is on)
- Reserve, then settle. When a build or fix starts, its CEILING in credits is taken (the cap in credits at the person's own plan, rounded up). When it ends, only the real cost in credits is kept (provider cost x 2, rounded up, at least 1) and the rest goes back. A person must have the ceiling free to start, otherwise 402 `insufficient_credits` before any paid call.
- Credits go back to the exact grants they came from. Unused reserve is returned WITHOUT extending a grant's expiry (otherwise trivial builds would keep credits alive for ever). A full refund after a failure DOES extend by 7 days, the same rule as today's generation refunds.
- Settling happens when a build ends (a new "settle" step in the Inngest job, after finish and after fail). It is idempotent: only a charge still "reserved" moves, so a retried step cannot return credits twice.
- Self-healing: when the person starts a build or reads one, ended builds with an unsettled charge are settled, and a fix charge left reserved for 15 minutes (a request that died) is refunded. Switching charging off later never leaves credits stuck, because settling and reconciling work on charges that already exist.

## Existing files touched (listed as the rules ask)
- `backend/src/routes/build.ts` (phase 10): inside `/build/start` and `GET /build/jobs/:id`, blocks that only run when charging is on (balance check, reserve, refund if queueing fails), plus one `reconcileCharges` call on each of the two routes. With charging off those add two cheap queries and change nothing else.
- `backend/src/codegen/build-inngest.ts` (phase 10): a "settle" step after finish and after fail. Does nothing when nothing was charged.
- `backend/src/routes/buildEdits.ts` (phase 17): the reserve before the paid call and the settle after it, in a try and finally.
- `backend/src/routes/buildPricing.ts` (phase 19 part 1): reports whether charging is on.
- `backend/manual-sql/baseline.sql`: the two new tables and their migration record.
- `backend/src/routes/index.ts` is NOT touched this time.
- `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`: status, log.
Not touched: auth, billing, webhooks, Lemon Squeezy, `lib/tokenWallet.ts`, `lib/edit-pricing.ts`, the old generation charging, `config/models.ts`, `config/plans.ts`, the pipeline file, the generators, the web app, the Synkrave Mobile App, every package-lock.json.

## Built
- `backend/src/codegen/charge-math.ts` (pure): what to do with a reservation (wait, settle, refund all), how many credits to keep, how to split returned credits over the grants they came from (newest draw first, never more than is outstanding), the ceiling.
- `backend/src/codegen/charging-flag.ts`: the switch.
- `backend/src/db/schema/build-charges.ts`, `manual-sql/2026-12-08_build_charges.sql`: tables `build_charges` (one row per charge: reserved, settled or refunded; a snapshot of the credit price and margin used; a unique index so one build has one charge) and `build_charge_draws` (which grant each credit came from and how much was returned). The existing draw table points at the old generations table and could not be reused.
- `backend/src/codegen/charge-store.ts`: reserve, settle (build and fix) and reconcile, each one transaction that locks the rows it changes, the same way the wallet does.
- Tests: `tests/lib/charge-math.test.ts` (11) and `tests/db/build-charges.test.ts` (13).

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler): the 11 tests of `charge-math.test.ts`: every settlement case, never keeping more than reserved, the split of returned credits, no double return, steady order. All earlier pure suites still pass: pricing 10, export 10, automation 40, agent 31, Expo 23, chat fixes 25, build spec 19, pipeline 26.
- RAN: a syntax check of every new or changed file.

## NOT tested (read this)
- ALL of the money code that touches the database: `charge-store.ts`, the hooks in `build.ts`, `build-inngest.ts` and `buildEdits.ts`, and the 13 tests of `build-charges.test.ts`. The assistant has no drizzle, PGlite or express, so none of it ran and it was not type checked (the database handle here is loosely typed, so the compiler may catch less than usual either way). CI is the first run. If CI fails, send me the file name first. Do NOT turn `MODE_A_CHARGING` on until CI is green and one real test build has been charged and settled for one account you control.
- The existing tests of `/build/start` and of the build routes were not run against the changed files. They should still pass (with charging off the new blocks do not run), but that is a claim, not a result.
- Whether the real numbers are sensible: the ceilings come from the placeholder caps (build cap and fix cap), which are guesses until measured.

## Open problems
- Spec generation is not charged yet (decision 6).
- A leftover reserve is returned to the grant it came from. If that grant expired in the meantime, the returned credits are lost with it. The window is the length of one build, so this is rare, but it exists.
- A person who has just enough credits for the ceiling cannot start a build even if it would have cost much less. That is the price of reserve and settle. A lower cap (a smaller ceiling) is the cure.
- Two chat fixes at once from the same person each reserve their own ceiling. Both are allowed if the credits are there.
- A build that fails keeps its provider cost on our books by design.
- Still waiting on the owner: the measurement run (now easier: `GET /api/admin/build-costs`), Vercel Pro, which model Mode A uses, the Neon SQL of phases 17 and 19.

## What is next
Phase 20 (the screens) is postponed by the owner. Everything in the backend plan is now delivered except the measured numbers and the owner actions above. Sensible next steps, in order: run CI and send me any failing file name, run the two Neon SQL files, run the measurement builds, then decide when to switch charging on.

Phase 19 complete (part 2 untested against a database). Write next for what comes after.
