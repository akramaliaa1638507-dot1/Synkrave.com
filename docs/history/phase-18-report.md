# LATEST PHASE (read this first): Phase 18

Status: delivered 2026-12-08. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No screen of the owner's apps was touched (rule 19). The export and deploy buttons wait for phase 20 (screens). No new table, no SQL to run.

The previous report is in `docs/history/phase-17-report.md`.

## Existing files touched (listed as the rules ask)
- `backend/src/lib/vercel-api.ts` (made earlier): two OPTIONAL options on `deployPreviewToVercel`, `framework` ("nextjs") and `source`. Left out, it behaves exactly as before (no framework, source "synkrave-preview").
- `backend/src/lib/github-push.ts` (made earlier): one OPTIONAL option, `message` (commit message). Left out, it commits "Export blueprint via Synkrave" as before.
- `backend/src/routes/index.ts`: mounts the new route file and lists its routes.
- `backend/src/codegen/generators/automation-scaffold.ts` and `tests/lib/automation-generator.test.ts` (phase 16): the README text about Resend and Vercel cron now states facts that were checked (see below).
- `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`: status, log.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, the old project export, GitHub, Bitbucket and Vercel preview routes, the pipeline, the other generators, the web app, the Synkrave Mobile App, every package-lock.json.

## What it does
A FINISHED build can leave Synkrave in three ways, always from its CURRENT files (accepted chat fixes included, undone ones not):
- `GET /api/build/jobs/:id/export.zip`: the project as a .zip in one folder.
- `POST /api/build/jobs/:id/export/github` { repo?, visibility? }: one commit in the person's own GitHub, with their saved connection. Same safety as the old export: an existing repository is only used if it carries `synkrave.json`.
- `POST /api/build/jobs/:id/deploy/vercel` and `GET .../deploy/vercel/:deploymentId`: a deployment in the person's own Vercel, as a Next.js project (web, agent and automation builds). An Expo mobile app answers 422 deploy_not_supported before Vercel is touched.
GitHub and Vercel responses carry `envVars` (name, note, required) read from the project's own `.env.example`, and `warnings`.

## Decisions I took (the owner can change them)
- Secrets never pass through Synkrave. The deployment is made WITHOUT environment variables. The person sets them in their own Vercel project and redeploys. Until then an agent or automation says plainly that it is not set up yet (the generated routes already do that). This keeps the rule that Synkrave never sees the customer's keys.
- The Vercel deployment is a PRODUCTION deployment, because Vercel runs cron jobs only on production (Vercel's documentation, checked).
- A failed Vercel build is answered with fixed text that sends the person to the build log in their Vercel dashboard. What Vercel says is never passed on (the existing rule of `vercel-api.ts`). Chat fixes (phase 17) can then repair the project.
- Builds are not written to the export history table: it points at the old blueprint projects table.
- Files that a chat fix DELETED stay in the GitHub repository (the push never removes files).

## Checked against the provider documentation this phase (web search, 2026-12-08)
- Vercel create-deployment API: POST /v13/deployments with inline `files`, `projectSettings` (required for the first deployment, then saved), `framework`, `skipAutoDetectionConfirmation`, states QUEUED, INITIALIZING, BUILDING, then READY or ERROR. This matches what `vercel-api.ts` already did.
- Vercel cron: the value of `CRON_SECRET` is sent as "Authorization: Bearer <secret>". This matches the generated automation routes. On the Hobby plan a cron job may run only ONCE A DAY, and a deployment with a more frequent schedule FAILS. Exports now warn about this (`warnings`) and the automation README says it.
- Resend send-email API (POST https://api.resend.com/emails, bearer key, JSON from, to, subject, text or html). This matches the phase 16 connector. The sender must be on a domain verified in Resend. The phase 16 README now says so. This closes the "from memory" caveat of phase 16 for Resend and for the cron secret and limits.
- NOT checked: the Slack and Discord webhook formats, and Vercel's upload limits for inline files (the code keeps the existing 4 MB cap).

## Built
- `backend/src/codegen/build-export.ts`: pure. File list plus the `synkrave.json` marker, slug, path and size checks, the environment variable list (a variable is "required" when the project needs it: the model key for an agent, the webhook or cron secret only when that route exists), the cron frequency warning.
- `backend/src/routes/buildExport.ts`: the four routes. Same gate as the other Mode A routes. Uses the existing GitHub and Vercel connections and the existing provider rate limiters.
- Tests: `tests/lib/build-export.test.ts` (10) and `tests/db/build-export-routes.test.ts` (9).

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler and zod): the 10 tests of `build-export.test.ts`, using the REAL agent and automation scaffolds: marker, determinism, variable list and "required", the cron warning, refusals, and a real ZIP header. All earlier pure suites still pass: automation 40, agent 31, Expo 23, chat fixes 25, build spec 19, pipeline 26.
- RAN: a syntax check of every other changed or new file.

## NOT tested
- The routes and their 9 tests (`build-export-routes.test.ts`), which replace GitHub and Vercel with fakes. The assistant has no drizzle, PGlite or express, so they did not run and were not type checked. CI is the first run. If CI fails, send me the file name first.
- A real push to GitHub or a real deployment to Vercel of a generated project. Nobody has run `next build` on any generated project yet. The first real Vercel deployment is the real test of everything built in phases 11 to 16.
- That Vercel's current Next.js preset accepts the files exactly as generated (versions of next, react and typescript are copied from the owner's web app, not tested).

## Open problems
- Vercel's documentation says Cron Jobs are a legacy feature being moved to "Schedules". It says a path-based schedule calls the route the same way and the secret works the same way, so the generated `vercel.json` should keep working, but nobody has tried it.
- Because the first deployment has no environment variables, an agent or automation does nothing useful until the person adds them and redeploys. The screens (phase 20) must say this clearly.
- A deleted file stays in the GitHub repository after a re-export.
- Build deployments are always production. No preview deployments, no custom domains.
- The 4 MB inline limit of the existing Vercel code is a placeholder from the preview feature. A big project could be refused.
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses, the Neon SQL of phase 17.

Phase 18 complete. Write next for phase 19.
