# MANIFEST phase1-step5 (outside the project folder, do NOT commit)

This ZIP is the FULL project with Phase 1 steps 1 to 5 already applied.
Compared with the ZIP uploaded on 2026-11-12 (Synkrave_com-main__2_.zip), these files are new or changed.
Branch: next-migration. Do NOT add package-lock.json (CI refreshes it).

New:
- .github/dependabot.yml
- .github/workflows/mobile-tests.yml
- backend/eslint.config.mjs
- web/vitest.config.ts
- web/tests/blueprint-diff.test.ts
- web/tests/blueprint-check.test.ts
- web/tests/blueprint-view.test.ts
- web/tests/plan-cta.test.ts
- docs/ROADMAP.md
- docs/PROJECT-BRIEF.md
- docs/history/README.md
- docs/history/phase-0-planning.md
- docs/history/phase-1-safety-net.md

Changed (complete files):
- .github/workflows/backend-tests.yml (audit job, lint job)
- .github/workflows/web-tests.yml (audit job, npm test step)
- backend/package.json (lint script, eslint packages)
- web/package.json (test script, vitest)

Verification: YAML, JSON and eslint config syntax checked locally. 49 web tests passed on a stand-in runner.
Real Vitest, ESLint, npm audit and the CI runs were NOT run here.
