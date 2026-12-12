# LATEST PHASE (read this first): Phase 12 and 20, web app part (Mode A screens, first version)

Status: web app part delivered 2026-12-09. The Synkrave Mobile App part is NOT done yet. The owner said "yes, start" to the plan below, so rule 19 (no screen changes without being asked) is satisfied. Everything is visible only to Mode A testers (backend switch plus allowlist). For everyone else nothing on screen changes. No new database table, no SQL.

The previous report is in `docs/history/phase-19-part2-report.md`. It still holds: both charging SQL files and CI are open owner actions.

## What the owner sees (web app, testers only)
- Create screen: the white button says "Build" instead of "Generate Blueprint" when the box holds the person's own text. It starts a real build and opens the build page. Templates and photos still make blueprints as before. The layout, colours and wording of the screen are unchanged.
- My projects, Active tab: a "Builds" list under the blueprints, same card style, with the kind, the state (Starting, Building, Ready, Didn't finish) and the date. A spinner shows while a build runs.
- New build page `/build/<id>`, built like the project page (back arrow, name, a kind badge, Deploy, Git and Export buttons, two tabs, one bar at the bottom):
  - While it builds: progress card ("Step n of m"). The build keeps going if the person leaves.
  - If it failed: the reason, and a button to try again.
  - Files tab: every file, tap one to read it.
  - Changes tab: the chat fixes. Each one is a proposal with the files it touches and Accept or Reject. The newest accepted one has Undo. Nothing changes until Accept.
  - Bottom bar "Ask for a change" (same look as the project screen). It says that nothing is saved until you accept, and is blocked while a proposal waits.
  - Deploy opens the existing Vercel sheet (websites, agents and automations; not mobile apps). Git opens the existing Git sheet (GitHub only for builds). Export downloads the ZIP.
  - After Deploy or Git, a card lists the environment variables the project needs and any warning (for example a schedule Vercel's free plan refuses). Keys stay with the owner's own Vercel; they never go through Synkrave.

## Files
New: `web-frontend/lib/api/build.ts`, `hooks/use-build.ts`, `components/build/build-screen.tsx`, `components/build/build-page.tsx`, `app/build/[id]/page.tsx`. Backend: `backend/src/routes/buildList.ts` (`GET /api/build/builds`, the list of a person's builds) and one test added to `tests/db/build-pricing-routes.test.ts`.
Existing files touched (listed as the rules ask): `web-frontend/components/home/home-screen.tsx` (the Build button, about 20 lines), `components/projects/projects-screen.tsx` (the Builds list), `hooks/use-git-push.ts` and `hooks/use-vercel-preview.ts` (one optional last argument, "build", which makes them talk to the build routes; left out they behave exactly as before), `backend/src/routes/index.ts` (mounts the list route). Nothing else in either app, no styles, no menus, no tabs.

## How the app knows someone is a tester
It asks `GET /api/build/pricing` once per session. That route answers 404 for everyone who is not a Mode A tester, so there is no separate flag to maintain. Any failure counts as "not a tester", so the normal screens never break.

## Tested
- RAN: strict TypeScript check of `lib/api/build.ts` against the app's real `client.ts`, `git.ts` and `vercel.ts` types: no errors in it. A strict check of the hooks and the build screen against the real internal types with simplified stand-ins for React, Next, TanStack and Lucide: no errors that point at a real mistake (what remained were limits of the stand-ins and of existing files). Syntax check and unused-import check of every web file touched.
- NOT RUN: the web app itself. This environment has no npm, so nothing was installed, built, rendered or clicked. Nobody has seen these screens in a browser. The backend routes behind them were also not run (database tests wait for CI).
- The existing web tests only cover pure library code, so none of them touches what changed.

## Open problems
- Never opened in a browser: expect small visual or behaviour mistakes. Send a screenshot or the error and I will fix it.
- The Vercel sheet still says "Preview" in places, because it is the existing sheet. For builds it makes a real production deployment. I did not touch its wording.
- The Git sheet still shows Bitbucket. Choosing it for a build answers "Builds can be pushed to GitHub for now."
- A tester account with too few credits gets a plain "not enough credits" message only once charging (MODE_A_CHARGING) is on.
- The Build button replaces blueprint generation for a tester for freeform text. A tester who wants a blueprint must use a template or turn nothing on; if that is not wanted, say so and it becomes a second button.
- Mobile app: not started. It follows the same plan: the Create button, the builds in My projects, the build screen, with the same backend.
- Phase 13 (live preview of websites) is not part of this and still needs Vercel Pro.

Phase 12 and 20, web part complete.

NOTE 2026-12-11 (owner correction): the mobile app part is POSTPONED by the owner (rule 19). It is not the next step.
