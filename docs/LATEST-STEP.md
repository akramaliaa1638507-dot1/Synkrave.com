# LATEST STEP (read this first)

Phase 3, step 1: rename the folder `web` to `web-frontend`.
Status: Delivered 2026-11-13, waiting for the owner.
Phase 2 is finished except the step 4 leftovers (see ROADMAP).
When the next step starts, this file moves into docs/history/ as `phase-3-step-1-rename-web.md`.

## What changed
- All 169 files of `web/` now live in `web-frontend/`. Content is unchanged, except web-frontend/README.md (Vercel Root Directory line).
- .github/workflows/web-tests.yml: paths, both working-directory lines and cache-dependency-path now say web-frontend. The workflow name stays `web-tests`, so run history stays together.
- .github/dependabot.yml: directory `/web-frontend`.
- backend/src/middleware/securityHeaders.ts: comment only (path of next.config.ts).
- docs: PROJECT-BRIEF (folder list), ROADMAP, history index files.
- The ZIP has NO package-lock.json. The old web/package-lock.json goes away with the old folder. The CI step "Refresh package-lock.json" creates web-frontend/package-lock.json and commits it. It resolves versions inside the package.json ranges, so some versions can be newer than before. The CI run will show if that breaks anything.
- mobile-tests.yml is NOT changed: the mobile folder is still `frontend` (it is renamed in step 3).
- The Vercel project keeps its name `synkrave-web`. Do not rename the project (backend CORS trusts preview URLs by project name).

## Verified
- A search of the whole project found no other place that points to `web/` (code, tests, workflows, dependabot).
- NOT run: install, typecheck, tests, build (no network, no node_modules).

## Owner steps (in this order)
1. Upload the files listed in the manifest (all of web-frontend/ plus the 10 other files) in one commit to next-migration.
2. Delete the old `web` folder on GitHub (folder menu, "Delete directory") or in Termux: `git rm -r web`. Second commit.
3. web-tests starts by itself and creates the new lockfile. Check that it turns green.
4. Until step 2 of Phase 3 is done, the Vercel preview of next-migration fails. That is expected. Production (main) is not touched.
5. Vercel, project synkrave-web: Settings, General, Root Directory: change `web` to `web-frontend`, save, then redeploy the next-migration preview. Only do this AFTER step 1 of this list.
