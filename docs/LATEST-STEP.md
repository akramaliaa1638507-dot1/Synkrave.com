# LATEST STEP (read this first)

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

## Owner steps (in this order)
1. Upload everything in the manifest in ONE commit to next-migration (both new folders and the changed files).
2. web-tests and mobile-tests start. Wait for both to turn green. web-tests will add web-frontend/package-lock.json by itself.
3. Delete the two OLD folders on GitHub, one commit: `web/` and `frontend/` (folder menu, "Delete directory", or Termux: `git rm -r web frontend`). This does not start any workflow.
4. Vercel: for the project that builds the website (synkrave-web) set Root Directory to `web-frontend`. If another Vercel project builds the mobile app, set its Root Directory to `mobile-app`. Save, then redeploy the next-migration preview. Do this AFTER step 3.
5. WARNING about Vercel: Root Directory is one setting for the whole project, not per branch. `main` still has the old folders. So after step 4, a new production deploy from `main` would fail. Until the final merge: do not push to main and do not press "Redeploy" on production. The live site keeps running as it is.
6. Check the preview of next-migration (health and email sign in, like before).

## Fix 1 (after the first upload, 2026-11-13)
First CI run in the new folder failed in `.github/workflows/web-tests.yml`: there was no web-frontend/package-lock.json yet. (a) setup-node tried to cache a lockfile that did not exist, before the refresh step could create it. (b) `npm audit` also needs a lockfile. Fixed: the cache is switched on after the refresh step, and the audit job makes a temporary lockfile if none exists. Not run here, CI will show.

