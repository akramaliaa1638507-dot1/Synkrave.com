# Phase 1: Safety net (CI and security checks)
Status: In progress (started 2026-11-12)

## Steps
- Step 1 (2026-11-12): Dependabot config. Files: .github/dependabot.yml. Verified: YAML parses locally, not tested on GitHub.
  Takes effect only after the file is on `main` (Phase 6). Mobile has version updates off (limit 0), security updates stay on.

- Step 2 (2026-11-12): npm audit job. Files: .github/workflows/backend-tests.yml, .github/workflows/web-tests.yml. Verified: YAML parses locally, not run on GitHub. Separate job, continue-on-error, read-only permissions. Mobile has no workflow yet (step 3).

- Step 3 (2026-11-12): mobile CI. Files: .github/workflows/mobile-tests.yml. Verified: YAML parses locally, not run on GitHub, typecheck not run. First run may be red (mobile type errors never checked before); fixed in step 6.

- Step 4 (2026-11-12): web unit tests. Files: web/package.json (test script, vitest devDependency), web/vitest.config.ts, web/tests/{blueprint-diff,blueprint-check,blueprint-view,plan-cta}.test.ts, .github/workflows/web-tests.yml (npm test step after typecheck). Verified: the 49 test cases pass locally against a small stand-in for Vitest (node:test), types checked with strict tsc against the stand-in. The real Vitest was NOT installed or run (no network). package-lock.json is refreshed by CI.

- Step 5 (2026-11-12): backend lint. Files: backend/eslint.config.mjs, backend/package.json (lint script, eslint, @eslint/js, typescript-eslint), .github/workflows/backend-tests.yml (new non-blocking `lint` job that needs `test`). Verified: config file syntax and YAML checked locally only. ESLint was NOT installed or run (no network), so the number of findings is unknown.

- Full ZIP (2026-11-12): owner asked for ONE full project ZIP with steps 1 to 5 already applied, because the per-step ZIPs held only a few files and the old ones expired. This ZIP is that. Delivery rule changed (see docs/PROJECT-BRIEF.md rule 6).

## Decisions
- 2026-11-12: Group minor and patch updates, weekly, few pull requests. Express and @types/express major updates ignored (Phase 2 does Express 5 by hand).
- 2026-11-12: Mobile (Expo) gets no automatic version bumps, because Expo packages must match the SDK.

- 2026-11-12: Audit is NOT blocking at first, because I could not run it (no network) and do not know today's result. Make it blocking after it has been clean.

- 2026-11-12: Mobile CI has no lockfile refresh step (Expo peer dependencies are strict, an automatic rewrite could fail). Blocking typecheck, so the real state is visible.
- 2026-11-12: Step 2 confirmed committed by the owner. Total roadmap: 7 phases (0 to 6), 39 steps.

- 2026-11-12: Tests import files with relative paths so Vitest needs no alias config. Only plain functions are tested for now, no React components.
- 2026-11-12: Step 3 confirmed committed by the owner.

- 2026-11-12: Lint is non-blocking and only covers backend/src (tests excluded). Type-aware rules no-floating-promises and no-misused-promises are the main value, they matter for async handlers and for Express 5.
- 2026-11-12: The lint job waits for the test job so it uses the refreshed package-lock.json.
- 2026-11-12: Step 4 confirmed committed by the owner.

## Left over
- Phase 3 must update the directories in .github/dependabot.yml and the paths in mobile-tests.yml after the folder rename.
