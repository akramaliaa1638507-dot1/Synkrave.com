# Phase 0: Planning documents
Status: Done (2026-11-12)

## Steps
- Step 1 (2026-11-12): Read-only architecture audit of Synkrave_com-main__2_.zip. Wrote docs/ROADMAP.md,
  docs/PROJECT-BRIEF.md and this history folder. Verified: read only, nothing run or typechecked.
- Step 2 (2026-11-12): owner committed the docs to branch `next-migration`. Done.

## Decisions
- 2026-11-12: Keep `frontend/` (it becomes the mobile app). Do not delete it.
- 2026-11-12: Rename folders in Phase 3: `web` to `web-frontend`, `frontend` to `mobile-app`.
- 2026-11-12: All work on branch `next-migration`. Merge into `main` only at the end of Phase 6.
- 2026-11-12: Express 5 applies to the backend (the only Express project). Web and mobile get a dependency review.
- 2026-11-12: Schema upgrade (Phase 4) comes before mobile catch-up (Phase 5), so mobile is built once.
- 2026-11-12: Software generation (real code) removed from the roadmap. Owner decides after Phase 6.
- 2026-11-12: Owner's module ideas reviewed one by one, see "Architecture decisions" in docs/ROADMAP.md. Shared folder accepted (Phase 4 step 5).
- 2026-11-12: Docs travel inside the project ZIP, so one ZIP is all that is handed to a new chat.

## Left over
- Nothing yet.
