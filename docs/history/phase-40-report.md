# LATEST PHASE: 40, honest message when the AI rejects a request (2027-01-02)

## Built
When the provider answers 400, 401, 403 or 404, the person no longer sees "couldn't be reached, try again". They see that the request was rejected and a retry will not help yet. Busy or server errors (429, 5xx) are unchanged. Error codes and admin details are unchanged.

Changed files: backend/src/lib/failure-detail.ts, backend/tests/lib/rejected-request.test.ts, docs. Includes all of phase 39.

No SQL, no new package. No screen change.

## Tested
Syntax check.

## NOT tested
Vitest, typecheck, CI, a real model call. Phase 39 is also not confirmed in CI.

## Open problems
CI result of phases 39 and 40. One real blueprint and one real build with a newer model.
