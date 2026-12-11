# LATEST PHASE (read this first): Phase 10

Status: delivered 2026-12-06. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No generator exists yet, so nothing can actually build code until phase 11.

The owner lifted the "wait for the phase 8 numbers" gate. Every limit below is therefore a PLACEHOLDER, changeable in the backend environment.

## Existing files touched (listed as the rules ask)
- `backend/src/lib/inngest/serve.ts`: imports the new Inngest function and adds it to the list.
- `backend/manual-sql/baseline.sql`: two new tables, one migration record row, "Expect 20 tables" in a comment.
- `backend/src/routes/build.ts`: the file made in phase 9, extended with two routes.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts` (Mode B's model list), `lib/inngest/client.ts`, `/api/generate` and its Inngest function, every other route and table, the web app, the Synkrave Mobile App.

## Built (all in backend/src/codegen/ unless noted)
- `generator.ts`: what a generator gives the pipeline (fixed rules, files Synkrave writes itself, an ordered plan of file groups, optional extra checks) and a registry. Plan checks and a filter that keeps only the files a group may write.
- `pipeline.ts`: the steps. plan, one model call per group, validate, repair (bounded), finish, fail, and a sweep for stuck jobs. Money rules copied from the blueprint pipeline: a model failure is reported and never thrown (so Inngest never pays twice), database errors are thrown (so they retry), a finished job is never touched again, a retried step returns early, and no call starts if its worst case could pass the job's cost cap.
- `build-inngest.ts`: the Inngest function `build-project` (event `build/requested`), registered in `serve.ts`.
- `group-call.ts`: the one shared model call. Streaming, no automatic retry, answer forced through an `emit_files` tool, fixed rules and spec sent as cached system blocks, failed calls keep their token usage.
- `validate-files.ts`: path safety, secrets, placeholders, empty files, broken package.json, size and count limits, a bracket balance warning. It CANNOT tell whether code compiles: that needs a machine that runs npm (phases 11 and 12).
- `job-cost.ts`, `limits.ts`: cost in micro dollars as an upper bound from `config/models.ts` rates, and the placeholder limits (cost cap 1.5 dollars, 2 repair attempts, 8,000 output tokens per call, 12 groups, 20 minute stale limit) with hard ceilings.
- `models.ts`: which model Mode A uses (`MODE_A_MODEL_ID`, and `MODE_A_SMALL_MODEL_ID` for the cheaper small-edit model used from phase 15). A model must already be a runnable entry of `config/models.ts`; nothing here adds one.
- `group-prompt.ts`: the text of a group call and of a repair call.
- `db/schema/build-jobs.ts` and `manual-sql/2026-12-06_build_jobs.sql` (with a DOWN section): tables `build_jobs` (one active job per person is enforced by the database) and `build_files`.
- `routes/build.ts`: `POST /api/build/start` (202, 409 if a build is running, 501 while no generator exists) and `GET /api/build/jobs/:id` (progress, file list without content, tokens, cost so far).
- Tests: `tests/lib/codegen-pipeline-pure.test.ts` (26), `tests/db/build-pipeline.test.ts`, `tests/db/build-start-route.test.ts`, helper `tests/helpers/build-fixtures.ts`.

## Tested
- RAN in the assistant's sandbox (stand-in for vitest, same zod version): the 26 pure tests, plus the 29 tests of phase 8 and 9, all passed.
- RAN: strict TypeScript check (TS 6.0.3) of every module that needs no database or SDK (limits, job-cost, validate-files, generator, group-prompt, models, and the phase 9 modules): no errors.

## NOT tested
- `tests/db/build-pipeline.test.ts` and `tests/db/build-start-route.test.ts`, `pipeline.ts`, `build-jobs.ts`, `routes/build.ts`, `build-inngest.ts`, `group-call.ts`: read only. They need express, drizzle, PGlite, Inngest and the Anthropic SDK, which are not installed here. CI is the first real run. If CI fails, send me the file name first.
- Both SQL files and the baseline never ran on a real Postgres.
- That Inngest really runs the steps in order, and that a retried step really skips paid work (the logic is tested directly, not through Inngest).
- The real model call: streaming, the forced tool, cache fields, the 240 second call limit inside a 300 second function. Never run.
- Existing tests: not run here.

## Open problems
- All limits are placeholders. The cost cap in particular is a guess: with today's model rates (10 and 50 dollars per million tokens) one call can cost up to about 0.40 dollars at the 8,000 token cap, so 1.5 dollars allows only a few calls. Set it from real numbers.
- No generator exists, so the pipeline has only ever run with a stub. Phase 11 is the first real use.
- Validation cannot compile code. A generated project can pass every check here and still fail to build. Phase 11 adds the real build in the preview machine.
- A database error right after a paid call would make Inngest repeat that call. Rare, and cost-capped, but not zero.
- Nothing charges credits yet (phase 17): `failBuildJob` is the hook for refunds.
- A job belongs to one spec and one target. A "project" that survives edits and versions (phases 13 to 16) does not exist yet.
- Open decisions still waiting: generated-app backend (assumed option A), which model Mode A uses (decision 13), Vercel Pro before charging (decision 11).
- No screen exists yet. Web and mobile screens arrive together from phase 11 (parity rule).

Phase 10 complete. Write next for phase 11.
