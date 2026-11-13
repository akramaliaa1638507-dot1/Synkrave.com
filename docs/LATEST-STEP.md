# LATEST STEP (read this first)

Phase 2, step 1: change the backend from Express 4 to Express 5 (versions only).
Status: Delivered 2026-11-13, waiting for the owner to commit and for CI.
When the next step starts, this file moves into docs/history/ as `phase-2-step-1-express5-versions.md`
and a new LATEST-STEP.md is written.

## What changed
- backend/package.json: `express` from ^4.19.2 to ^5.1.0, `@types/express` from ^4.17.21 to ^5.0.0.
- No source file was changed on purpose. Errors from CI are fixed in steps 2 and 3.
- Docs: ROADMAP tracker, history index, and the old LATEST-STEP (Phase 1 step 7) moved to docs/history.
- The ZIP has no package-lock.json files (brief rule 7). The lockfile on GitHub stays as it is.
  The CI step "Refresh package-lock.json" rewrites backend/package-lock.json and commits it back.

## Reading of the code (read only, nothing was run)
- No wildcard or optional-segment route paths, no app.del, no req.param, no req.query writes found.
- req.body: 19 routes call parseBody(schema, req.body). Express 5 (body-parser 2) leaves req.body
  undefined when no JSON body arrives, instead of {}. Two routes already use `req.body ?? {}`
  (projectExportGithub.ts, auth.ts delete account). rateLimit.ts already allows undefined.
  Other routes have required fields, so they answer 400 as before. Low risk, to be proven by tests.
- Places to watch in CI and preview: express.raw on /api/webhooks/lemonsqueezy, inngest/express adapter,
  Vercel Express preset, new @types/express 5 typecheck errors, tests/lib/*hardening tests.
- app.ts body-parser comment is now stale (Express 5 brings body-parser 2.x). Fixed in step 5.
  Whether body-parser 2.x contains the fix for the CVE named there was NOT checked. npm audit job will show it.

## Verified
- package.json edit checked by reading. JSON is valid.
- NOT run: npm install, typecheck, tests, lint, any GitHub run (no node_modules, no network).

## Owner steps
1. Upload backend/package.json and the changed docs (list in the manifest) to next-migration, one commit.
2. Wait for backend-tests. It may be red because of new type errors. That is expected.
3. Send the red log. Say which file first, then wait for that file's code (step 2).
4. Also delete `.github/workflows/frontend-tests.yml` on GitHub. It still runs (frontend-tests #3).
