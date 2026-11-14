# Phase 4: Schema system upgrade (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Design of the missing website kind | phase-4-step-1-design-web-platform.md | Done (owner chose B) |
| 2 | Backend: new kind `web_platform` (schema, registry, detection, prompts, templates, export docs, health check, tests) | phase-4-step-2-backend-web-platform.md | Done (CI green, 147bee0) |
| 3 | web-frontend screens and checks | | Pending |
| 4 | schema_migrations table and runner | docs/LATEST-STEP.md | Delivered, not run (waiting for upload and CI) |
| 5 | Shared folder spike | | Pending |
| 6 | Verify, one real generation per kind | | Pending |

## Decisions of this phase
- 2026-11-14: The owner chose option B: a NEW kind (not new parts inside `website`). Working id `web_platform`.
