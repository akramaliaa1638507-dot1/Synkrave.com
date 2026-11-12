# Phase 1, step 2: npm audit
Status: Done (owner uploaded 2026-11-12)

## What was done
- Added a separate `audit` job to backend-tests.yml and web-tests.yml: `npm audit --omit=dev --audit-level=high`.
- Job is NOT blocking (continue-on-error), read-only permissions. Read the result in the job log.

## Files
- .github/workflows/backend-tests.yml (changed)
- .github/workflows/web-tests.yml (changed)

## Verified
- YAML parses locally. npm audit not run (no network). Today's result is unknown.

## Decision
- Not blocking at first. Make it blocking after it has been clean for a while.
