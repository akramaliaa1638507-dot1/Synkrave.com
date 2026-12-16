# LATEST PHASE: 21 follow-up, review item R2-3 (part), payment data on deletion (2026-12-16)

User isolation test: CI #22 green.

## Built
Deleting an account now empties the payload of that person's stored payment events (matched by user id or email).

Changed: backend/src/routes/auth.ts, docs. New: backend/tests/db/account-deletion.test.ts, docs/history/phase-21-isolation-report.md. No SQL or package change.

## Tested
Nothing run locally.

## NOT tested
The test run. Real Lemon Squeezy payloads.

## Open problems
R2-3 is only partly done: events of accounts deleted earlier are not cleaned, there is no time limit on stored payloads, and the audit log and feedback comments stay.

Next: upload and check CI.
