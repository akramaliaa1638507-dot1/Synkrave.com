# LATEST PHASE (read this first): Phase 22 (launch and first 100 customers plan)

Status: delivered 2026-12-11. Docs only: `docs/LAUNCH-PLAN.md`. No code, no SQL, no screen changed. Previous report: `docs/history/phase-21-part2-report.md`. UI phases 12, 13 and 20 stay postponed by the owner (rule 19).

## What was built
`docs/LAUNCH-PLAN.md`, eleven sections:
1. Where we stand, weakest points first: no live preview, Mode A never used end to end, build cost unknown, failed builds refunded in full while we still pay the model, specs free to the customer.
2. Positioning: one line, what is really different (four product types, the customer owns the code, pay per real use), what not to claim.
3. Offer for the first 100: 20 founding members with a credit grant through the existing admin route, then normal plans; no discounts before cost is known, no lifetime deals. Credit math per plan from the code: a worst-case build is charged $3.00, so Starter buys 3 a month, Pro 9, Elite 26.
4. Channels in order: own network, build in public, short recordings, communities, template pages; Product Hunt only after a preview exists.
5. Money model: contribution formula, a worked example (Starter about $2.40 or 27% before fixed costs at a 20% failure rate, a guess), why the failure rate decides the margin (2 x (1 - f)), the yearly plan question.
6. Onboarding, the first 10 minutes.
7. Metrics with six read-only SQL queries for Neon.
8. Daily and weekly cost watch.
9. Triggers and actions when cost per customer is too high, cheapest first.
10. Stage timeline tied to LAUNCH-CHECKLIST.md.
11. The list of assumptions to replace with real numbers.

## Tested
- Checked against the code: plan prices and credits (config/plans.ts), credit value per plan and the 2x margin (lib/edit-pricing.ts, codegen/build-pricing.ts), the $1.50 job cap and $0.25 fix cap (codegen/limits.ts, edit-limits.ts), the admin credit grant route, column names of the queries (manual-sql files).
- The credit table and the worked example were recalculated by hand.

## NOT tested
- The SQL queries never ran (no database here). If one errors in Neon, send me the message.
- Lemon Squeezy's fee and how yearly renewals grant credits were not looked up; the plan says to check both.

## Open problems
- Almost every number in the plan is a guess until the phase 8 cost run and a month of real customers.
- The plan says plainly that a public launch without a preview competes on Synkrave's weakest point. That stays your decision.

Phase 22 complete. All planned non-UI phases (7 to 22) are done. Next: your results from the launch checklist (CI, load check, first real build), or a UI phase when you ask for it.
