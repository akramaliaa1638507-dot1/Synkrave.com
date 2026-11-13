# Phase 1: Safety net (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Dependabot | phase-1-step-1-dependabot.md | Done |
| 2 | npm audit | phase-1-step-2-npm-audit.md | Done |
| 3 | Mobile CI | phase-1-step-3-mobile-ci.md | Done |
| 4 | Web unit tests | phase-1-step-4-web-tests.md | Done |
| 5 | Backend lint | phase-1-step-5-backend-lint.md | Done |
| 6 | Rebuild next-migration from main | not started | Postponed to the Phase 6 merge gate (owner decision 2026-11-13) |
| 7 | Frontend TypeScript fixes, CI hardening, CI results | phase-1-step-7-frontend-ts-and-ci.md | Done |

## Decisions of this phase
- 2026-11-12: Audit and lint jobs are not blocking at first, because they could not be run here and their results are unknown.
- 2026-11-12: Phase 1 grew from 6 to 7 steps (new step 6, branch rebuild).
- 2026-11-12: History is kept per step. See docs/history/README.md.
- 2026-11-13: Owner postponed step 6. He keeps working on next-migration and makes one merge into main when all phases are done. The merge gate (Phase 6 step 6) must deal with the branch being far behind main.
