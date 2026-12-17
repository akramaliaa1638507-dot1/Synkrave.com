# LATEST PHASE: 21 follow-up, clear message when the AI provider fails (2026-12-17)

PR 19 merged, main CI green. Owner checked live: signup, delete and Privacy work. A tester Build fails with a generic error. The owner says the Anthropic account has never had a balance, so no AI feature can work until he adds one.

## Built
A provider error that reaches the error handler answers 503 ai_unavailable with a plain sentence. Privacy intro no longer says "database blueprint".

Changed: backend/src/lib/http.ts, web lib/api/describe-error.ts and generation.ts, both privacy pages, docs. New: backend/tests/lib/ai-unavailable.test.ts.

## Tested
Nothing run locally.

## NOT tested
Test run, live. It is not confirmed that the Build failure is this error.

## Open problems
No AI balance: blueprint generation, builds and fixes cannot work.

Next: upload, CI, merge.
