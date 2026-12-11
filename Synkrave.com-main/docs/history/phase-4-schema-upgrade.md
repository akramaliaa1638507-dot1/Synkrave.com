# Phase 4: Schema system upgrade (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Design of the missing website kind | phase-4-step-1-design-web-platform.md | Done (owner chose B) |
| 2 | Backend: new kind `web_platform` (schema, registry, detection, prompts, templates, export docs, health check, tests) | phase-4-step-2-backend-web-platform.md | Done (CI green, 147bee0) |
| 3 | web-frontend screens and checks | phase-4-steps-3-5-web-frontend.md | Done (CI green, c4bcfdf) |
| 4 | schema_migrations table and runner | phase-4-step-4-schema-migrations.md | Done (CI green, 3a5bed2) |
| 5 | Shared folder: option B (two copies + a test that compares them) | phase-4-steps-3-5-web-frontend.md | Done (CI green, c4bcfdf) |
| 6 | Verify, one real generation per kind | | Postponed: needs Anthropic credit (before Phase 6) |

## Decisions of this phase
- 2026-11-14: Step 5: the owner chose option B (keep two copies and add a test that compares them) over moving to a shared folder. A shared folder stays possible later.
- 2026-11-14: The owner chose option B: a NEW kind (not new parts inside `website`). Working id `web_platform`.
