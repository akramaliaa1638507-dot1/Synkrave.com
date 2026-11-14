# Phase 3, steps 3 to 5: rename frontend to mobile-app, CI paths, verify

Phase 3, steps 1, 3 and 4 in one ZIP: `web` is now `web-frontend`, `frontend` is now `mobile-app`, CI and dependabot use the new names.
Status: Delivered 2026-11-13, waiting for the owner. Steps 2 and 5 are owner steps (Vercel and checking).
Phase 2 is finished except the step 4 leftovers (see ROADMAP).
When the next step starts, this file moves into docs/history/ as `phase-3-steps-3-5-rename-mobile.md`.

## What changed
- `web/` (169 files) is now `web-frontend/`. `frontend/` is now `mobile-app/`. Content is the same, except comments and web-frontend/README.md.
- 27 comment lines in web-frontend and 6 in mobile-app now say `mobile-app/...` instead of `frontend/...` ("ported from ..."). Comments only.
- .github/workflows/web-tests.yml and mobile-tests.yml: paths, working-directory, cache path use the new folders. Workflow names stay, so run history stays together.
- .github/dependabot.yml: `/web-frontend` and `/mobile-app`.
- backend/src/middleware/securityHeaders.ts: comment only.
- docs: PROJECT-BRIEF, ROADMAP, history files.
- Lockfiles: web-frontend has none in the ZIP (CI creates it). mobile-app/package-lock.json IS in the ZIP, because mobile-tests runs `npm ci` and nothing creates a lockfile for it. It is the same file that was in the project ZIP, and mobile has not changed since.
- The Vercel project names stay (`synkrave-web` for the website). Do not rename them.

## Verified
- Two searches of the whole project: the only remaining mentions of the old names are notes in docs, history files, the npm package name `synkrave-frontend`, and two generic words in backend comments. The second search found the mobile-tests cache path, which is fixed.
- NOT run: install, typecheck, tests, build (no network, no node_modules).

## What went wrong on the way (kept so it is not repeated)
- web-tests: setup-node tried to cache a lockfile that did not exist yet, before the refresh step could create it. npm audit also needed a lockfile. Fixed in web-tests.yml (cache switched on after the refresh step, temporary lockfile for audit).
- mobile-tests: `repo-update` (the owner's Termux uploader) SKIPS every package-lock.json by design, so mobile-app/package-lock.json never arrived and `npm ci` failed. Fixed by pushing the file with git from ~/Universal-Repo-Updater/repos/Synkrave.com (commit 1cc63b4). Remember: lockfile changes cannot go through repo-update.
- A first search for the old folder name missed one line (mobile-tests cache path). Always search the whole project for the old name, including workflow cache paths.
