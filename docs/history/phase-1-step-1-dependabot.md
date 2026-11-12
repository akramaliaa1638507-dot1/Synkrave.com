# Phase 1, step 1: Dependabot
Status: Done (owner uploaded 2026-11-12)

## What was done
- Added .github/dependabot.yml: weekly, grouped minor and patch updates for backend and web (max 3 pull requests each), monthly for GitHub Actions.
- Express and @types/express major updates are ignored (Phase 2 does Express 5 by hand).
- Mobile (Expo) has version updates off (limit 0) because Expo packages must match the SDK. Security updates stay on.

## Files
- .github/dependabot.yml (new)

## Verified
- YAML parses locally. Not tested on GitHub.
- GitHub reads this file only from `main`, so it starts working after the Phase 6 merge.

## Left over
- Phase 3 must update the directories in the file after the folder rename.
