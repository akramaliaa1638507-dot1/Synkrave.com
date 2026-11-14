# History

One file per STEP: `phase-<P>-step-<S>-<short-name>.md`.

## Where files live
- The newest finished step: `docs/LATEST-STEP.md` (outside this folder, so it is read first).
- All older steps: this folder.
- Phase 0 has one combined file (phase-0-planning.md). Phases 1 to 5 have an index (phase-1-safety-net.md, phase-2-express5.md, phase-3-folder-rename.md, phase-4-schema-upgrade.md, phase-5-mobile-catches-up.md).

## When a new step starts
1. Move the content of `docs/LATEST-STEP.md` into `docs/history/phase-<P>-step-<S>-<name>.md`.
2. Write a new `docs/LATEST-STEP.md` for the new step.
3. Update the progress tracker in docs/ROADMAP.md and the phase index if there is one.

## Template
```
# Phase P, step S: Name
Status: Done (date) / In progress

## What was done
## Files (new or changed)
## Verified (ran / typechecked / read only, CI result)
## Decisions
## Left over
```
