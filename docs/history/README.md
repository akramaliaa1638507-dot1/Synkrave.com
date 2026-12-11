# History

From the phases-only upgrade (phase 7 onward): one file per PHASE, named with the real number, for example `phase-7-report.md`.

## Where files live
- The newest finished phase report: `docs/LATEST-PHASE.md` (outside this folder, so it is read first).
- All older phase reports: this folder. Never delete anything here. Do not open it unless debugging.
- Old files from phases 0 to 6 keep their old names (one file per step). Phases 1 to 5 have an index file (phase-1-safety-net.md and so on).
  The last old step report is phase-6-steps-3-to-6-last-step-report.md (it used to be docs/LATEST-STEP.md).

## When a new phase is delivered
1. Move the content of `docs/LATEST-PHASE.md` into `docs/history/` as `phase-<its real number>-report.md`, for example `phase-7-report.md`.
2. Write a new `docs/LATEST-PHASE.md` for the new phase.
3. Update the tracker in docs/ROADMAP.md and the log in docs/PROJECT-BRIEF.md.

## Template
```
# Phase 7: Name (use the real number)
Status: Done (date) / In progress

## Built
## Tested
## NOT tested
## Open problems
```
End with the real numbers, for example: Phase 7 complete. Write next for phase 8.
