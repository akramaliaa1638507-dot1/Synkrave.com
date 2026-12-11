# LATEST PHASE (read this first): Phase 19, part 1 of 2

Status: part 1 delivered 2026-12-08. Backend only. Nothing a user sees has changed, and NOBODY IS CHARGED. No screen of the owner's apps was touched (rule 19). No new table, no SQL to run.

The previous report is in `docs/history/phase-18-report.md`.

## Why only part 1
Phase 19 is "credits and pricing from measured cost". Two things are missing for the second half:
1. No real cost has been measured. The phase 8 measurement run (real builds with a real model) has not happened, so every price would be a guess.
2. The second half moves money (a ledger, refunds, charging real customers) and removes the safety net of the tester allowlist. I cannot run any database code here, so that code would be written blind and untested. Money code should not be.
So this part builds what is safe and gives the owner the tool to measure. Part 2 waits for the measurement and for the owner's decisions below.

## Existing files touched (listed as the rules ask)
- `backend/src/routes/index.ts`: mounts the two new route files and lists them in its comment.
- `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`: status, log.
Not touched: auth, billing, webhooks, Lemon Squeezy, the token wallet (`lib/tokenWallet.ts`), `lib/edit-pricing.ts`, `config/models.ts`, `config/plans.ts`, the pipeline, `routes/build.ts`, every generator, the web app, the Synkrave Mobile App, every package-lock.json.

## Built
- `backend/src/codegen/build-pricing.ts` (pure): credits for a cost, using the rule the rest of Synkrave already uses (provider cost x margin of 2, whole credits, rounded up, at least 1 for anything that cost something). The margin and the credit price are passed in from `lib/edit-pricing.ts` and the plans, so there is one source for them. Also the reading of cost rows: per target, the average, median, p90 and maximum cost, average credits, average tokens, average repairs, and the cost of chat fixes.
- `GET /api/admin/build-costs?days=30` (admin only, read-only, `routes/adminBuildCosts.ts`): finished builds of the last N days (newest 500) with tokens, cost, repairs and the cost of their chat fixes, plus the summary above. THIS IS THE MEASUREMENT TOOL: switch Mode A on for yourself, run real builds of each kind, then read this page of numbers. It includes every account.
- `GET /api/build/pricing` (Mode A gate, `routes/buildPricing.ts`): the CEILINGS, in credits, at the person's own plan: the most one build can cost (its spending cap), the most one chat fix can cost, and how many fixes a build may have. It says `charging: "off"` and `basis: "ceiling"`, and it deliberately shows no typical price, because none is known.
- Tests: `tests/lib/build-pricing.test.ts` (10) and `tests/db/build-pricing-routes.test.ts` (6).

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler): the 10 tests of `build-pricing.test.ts`: rounding up without charging an extra credit on an exact number, the floor of one credit, margin and credit price, bad pricing refused, percentiles, ignoring unfinished builds, grouping by target, fix costs, empty input. All earlier pure suites were not affected (no existing file they use changed).
- RAN: a syntax check of every new or changed file.

## NOT tested
- The two routes and their 6 tests (`build-pricing-routes.test.ts`). The assistant has no drizzle, PGlite or express, so they did not run and were not type checked. CI is the first run. If CI fails, send me the file name first.
- Whether the numbers mean anything: every cost in the tests is made up. Real ones come from the measurement run.

## About the cost figure
The cost saved with a build or a fix is a deliberate UPPER BOUND: cache reads are priced as full input (`codegen/job-cost.ts`). So it is never lower than the provider invoice, and credits worked out from it never undercharge. For the true cost, compare the tokens in the cost view with the provider invoice. The cost view uses the cheapest paid credit price, which is the safe choice for a comparison.

## What part 2 would be (proposal, nothing of it is built)
1. A ledger table `build_charges` plus a table of which token grants each charge drew from (the existing draw table points at the old generations table and cannot be reused), with reserve, settle and refund in one transaction per build.
2. Reserve the ceiling credits when a build or fix starts, settle to the real cost when it ends, refund the difference, and refund in full when the build fails for a Synkrave reason (the same rule as today's generations).
3. Everything behind a new switch `MODE_A_CHARGING`, off by default, so turning it on is a separate, deliberate step.
4. Only after real measurement and a clean first run in CI: remove or widen the tester allowlist, decide the free tier.

## Decisions I need from the owner before part 2
1. Run the measurement: Mode A on for yourself, a few real builds of each kind (web, agent, automation, Expo), a few chat fixes, then send me the numbers from `/api/admin/build-costs` (or the file).
2. Does a build use the free monthly credits (the existing wallet) or only paid credits?
3. Is there a Starter plan for Mode A, or is Mode A only for paying plans?
4. Do tester accounts pay once charging is on, or stay free?
5. Still open from before: which model Mode A uses (the small model setting `MODE_A_SMALL_MODEL_ID` falls back to the build model), Vercel Pro, and the Neon SQL of phase 17.

## Open problems
- Everything in the limits files is still a guess until measured.
- The cost view caps at the newest 500 builds in the window.
- A build that fails keeps its cost on the books (correct: the provider charged it), but nobody decides yet whether the customer would be refunded. That is decision 2 and 4 above plus the refund rule in point 2 of the proposal.

Phase 19 part 1 complete. Part 2 waits for the numbers and decisions above. Write next to continue with part 2, or to go to phase 20 (screens).
