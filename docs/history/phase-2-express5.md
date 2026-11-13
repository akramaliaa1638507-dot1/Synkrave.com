# Phase 2: Express 4 to Express 5 (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Express and @types/express versions | phase-2-step-1-express5-versions.md | Done |
| 2 | Fix typecheck errors | (none needed, CI green) | Done |
| 3 | Fix test failures | (none needed, CI green) | Done |
| 4 | Preview deploy tests | docs/ROADMAP.md | Partly done, rest postponed |
| 5 | Stale comments, body-parser override | phase-2-step-5-stale-comments.md | Done |
| 6 | Web and mobile dependency review | phase-2-step-6-dependency-review.md | Done (docs only) |

## Decisions of this phase
- 2026-11-13: Steps 2 and 3 needed no code, because backend-tests was green right after the version change.
- 2026-11-13: Step 4 tested only API health and email sign in. Generate, edit preview, Lemon Squeezy webhook and Inngest sync are postponed (no Anthropic balance, Lemon Squeezy not set up). Run them before the final merge (Phase 6).
- 2026-11-13: body-parser is forced to ^2.4.0 with "overrides" (CVE-2026-111181 fix).
