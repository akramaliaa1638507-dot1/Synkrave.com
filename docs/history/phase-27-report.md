# LATEST PHASE: 27, self-serve plan upgrade (2026-12-30)

## Built
A paying user can move to a higher plan (Pro or Elite) on web and mobile. The price and extra credits are shown first. Paddle charges the difference for the rest of the period; the webhook grants the same share of the extra credits. Downgrades and monthly/yearly switches stay by email.

Changed: backend (lib/paddle.ts and lib/plan-change.ts new, routes/billing.ts, lib/billing-sync.ts, db/schema, manual-sql, config/helper-knowledge.ts, one test), web plans screen (new upgrade-button.tsx), mobile plans screen and api.ts, ci.yml. Includes phases 23 to 26.

## Owner steps
Neon: run 2026-12-30_paddle.sql, then 2026-12-30_plan_change.sql, one statement at a time, BEFORE uploading the code.

## Tested
Syntax parse only.

## NOT tested
CI, typecheck, tests, build, the SQL, any Paddle call. Phase 26 is still open.

## Open problems
The preview and webhook rely on Paddle's line_items proration rate: confirm in sandbox. Enterprise and downgrades are by hand.
