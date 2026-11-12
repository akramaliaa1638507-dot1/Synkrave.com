# Phase 1, step 3: mobile CI
Status: Done (owner uploaded 2026-11-12)

## What was done
- Added .github/workflows/mobile-tests.yml: `npm ci` and `npm run typecheck` in the `frontend` folder (becomes `mobile-app` in Phase 3).
- No lockfile refresh step on purpose (Expo peer dependencies are strict).
- Typecheck is blocking, so the real state is visible.

## Files
- .github/workflows/mobile-tests.yml (new)

## Verified
- YAML parses locally. Mobile typecheck NOT run (no node_modules here). The first run may be red because mobile type errors were never checked. That is information, not a new break.

## Left over
- Fix mobile type errors if the run is red (Phase 1 step 7).
- Phase 3 must update the paths in this file after the folder rename.
