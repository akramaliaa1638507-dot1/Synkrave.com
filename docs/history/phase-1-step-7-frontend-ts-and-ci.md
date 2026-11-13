# Phase 1, step 7: frontend TypeScript fixes and CI hardening

Phase 1, step 7 (partly, done early): frontend TypeScript fixes and CI hardening.
Status: Done (owner committed 2026-11-13, commit 41aaad3 on next-migration). GitHub runs on that commit: backend-tests #117, mobile-tests #2 and frontend-tests #3 all green (seen in a screenshot). web-tests was not visible in that screenshot. Step 6 (rebuild next-migration from main) was postponed by the owner on 2026-11-13 and moves to the Phase 6 merge gate.

## A. Frontend TypeScript errors (5 errors, 4 files)
The owner's Termux check listed these. They could NOT be reproduced here (no node_modules, no network),
so the causes below come from reading the code. Nothing was hidden with any, @ts-ignore or a weaker tsconfig.

| File and line | Cause | Fix |
|---------------|-------|-----|
| app/account.tsx:49 | `deleteAccount` is on the session controller but not on the session context, so the Delete account screen read a function that did not exist. This is also a real bug at runtime. | frontend/lib/session.tsx: added `deleteAccount` to SessionContextValue and to the provider value. |
| components/AuthScreen.tsx:664 | `StyleSheet.absoluteFillObject` (React Native 0.86 types). Cause is the most uncertain of the five. | Same style written out: position absolute, top, right, bottom, left all 0. |
| components/EditPanel.tsx:138 | The global `JSX` namespace is gone in @types/react 19. | `ReactElement` imported from react. |
| hooks/useModelCatalog.ts:35 and :41 | A readonly array went into a state setter that expects a mutable array. | Pass a copy `[...FALLBACK_MODELS]`. The constant stays readonly. |

## B. Workflow review (claims versus the project files)
- `frontend-tests.yml` does NOT exist in the project ZIP. The ZIP has backend-tests.yml, web-tests.yml, mobile-tests.yml. The file the owner saw is a leftover on the branch next-migration (GitHub run "frontend-tests #1"). The owner must delete `.github/workflows/frontend-tests.yml` on GitHub. Uploading a ZIP never deletes files.
- web-tests.yml already runs lint, typecheck, `npm test` (49 tests since step 4) and build, and its path filter names itself correctly.
- Backend typecheck is NOT `continue-on-error` in the ZIP. It is enforced. Only the `audit` and `lint` jobs are non-blocking.
- Mobile had no workflow on the old branch. The ZIP has mobile-tests.yml (typecheck only).
- Node 22 is used everywhere and matches `engines` 22.x.
- Changed in this step (all three workflows): default permission is read-only, write only for the job that refreshes the lockfile; checkout no longer saves git credentials; the token is given only to the refresh step and used for the push; timeouts added to every job.
- Kept: the automatic lockfile refresh. It is useful while this branch changes dependencies. Remove it before the Phase 6 merge so main only uses the committed lockfile.
- Needs GitHub settings, cannot be seen in files: branch protection and required status checks, Actions permissions, secret scanning.

## C. Tests
- Existing: backend 19 test files (about 260 cases: auth cookies, sessions, admin, billing webhook, generation, quota, password reset, hardening). Web 4 files (49 cases, step 4). Mobile 0.
- Added in this step: none. Reason: nothing new can be run here (no network), and an unrun test can turn CI red for the wrong reason.
- Recommended next: mobile Vitest for pure logic (blueprintCheck, planDisplay, sessionController, editController). Needs a regenerated frontend/package-lock.json first (owner can run npm install in Termux). Backend tests for edit proposals, export and git push routes.

## Verified
- All three workflow files parse as YAML and have the intended permissions and timeouts.
- The readonly state setter error and its fix were reproduced in a small isolated TypeScript file.
- NOT run: frontend typecheck, backend and web tests, lint, builds, any GitHub run.

## Owner steps
1. Upload the files listed in the manifest to next-migration.
2. Delete `.github/workflows/frontend-tests.yml` and the stray MANIFEST file at the repo root.
3. In Termux run the frontend typecheck again and send the result.
