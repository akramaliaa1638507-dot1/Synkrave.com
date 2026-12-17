# LATEST PHASE: 21 follow-up, the two advisory CI jobs (2026-12-17)

## Built
.github/workflows/format.yml formats backend/src and web app/components on next-migration and commits. Style file .prettierrc.json (width 140). Unused code job now installs typescript with knip.

## Tested
Nothing run.

## NOT tested
Both workflows. Knip may report real unused code once it can run.

## Open problems
This ZIP also carries the AI error message fix. After the format commit, the assistant needs a fresh repository ZIP before changing code, or the next upload would undo the formatting.

Next: upload, check the format run, run CI by hand on next-migration.
