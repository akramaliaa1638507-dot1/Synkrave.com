# Phase 1, step 5: backend lint
Status: Done (owner uploaded 2026-11-12)

## What was done
- Added backend/eslint.config.mjs (typescript-eslint, type-aware rules no-floating-promises and no-misused-promises, no-explicit-any as warning).
- Added `lint` script and eslint, @eslint/js, typescript-eslint to backend/package.json.
- Added a separate `lint` job to backend-tests.yml. It waits for the `test` job (so it uses the refreshed lockfile) and is NOT blocking (continue-on-error). Only backend/src is checked.

## Files
- backend/eslint.config.mjs (new)
- backend/package.json (changed)
- .github/workflows/backend-tests.yml (changed)

## Verified
- Config syntax, YAML and JSON checked locally. ESLint was NOT run (no network), number of findings unknown.

## What the owner saw on GitHub (screenshots, 2026-11-12 about 09:06)
- Branch next-migration: 5 commits ahead of main and 1541 commits behind main.
- A workflow run named `frontend-tests #1` (green). No workflow with that name exists in the project ZIP, so it is a leftover file from old branch history.
- No runs of backend-tests, web-tests or mobile-tests on next-migration were visible after the upload.
- A file MANIFEST-phase1-step... was committed at the repo root by mistake. It is not part of the project and should be deleted.
