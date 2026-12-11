# Phase 1, step 4: web unit tests
Status: Done (owner uploaded 2026-11-12)

## What was done
- Added Vitest to web and 49 tests for plain functions: blueprint-diff, blueprint-check, blueprint-view, plan-cta.
- Added `npm test` step to web-tests.yml after typecheck.
- Tests import with relative paths, so Vitest needs no alias config. React components are not tested yet.

## Files
- web/package.json (changed: test script, vitest)
- web/vitest.config.ts (new)
- web/tests/blueprint-diff.test.ts, blueprint-check.test.ts, blueprint-view.test.ts, plan-cta.test.ts (new)
- .github/workflows/web-tests.yml (changed)

## Verified
- The 49 cases pass locally on a small stand-in for Vitest (node:test) and type check under strict tsc against the stand-in.
- The real Vitest was NOT installed or run (no network). package-lock.json is refreshed by CI.
