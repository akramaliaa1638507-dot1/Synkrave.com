# LATEST PHASE: 21 follow-up, user isolation test (2026-12-16)

S4: CI #21 green. The owner says Mode A is switched on, but he has no Anthropic credit, so no real build yet. All recent work is on next-migration, not on main.

## Built
backend/tests/db/user-isolation.test.ts: a second signed-in user must get 404 for another user's project and build. No app code changed.

## Tested
Nothing run locally.

## NOT tested
The test run (CI will run it). Export, deploy, fix and admin routes are not covered by it.

Next: upload and check CI.
