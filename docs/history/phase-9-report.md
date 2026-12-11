# LATEST PHASE (read this first): Phase 9

Status: delivered 2026-12-06. Backend only, behind a switch that is OFF. Nothing a user sees has changed.

## Existing files touched (listed as the rules ask)
- `backend/src/routes/index.ts`: one import, one `router.use(build)`, two comment lines.
- `backend/src/lib/kind-tools.ts`: the word `export` added to the helper `tidy`. Nothing else.
- `backend/manual-sql/baseline.sql`: the new table, one migration record row, "Expect 18 tables" in a comment.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/env.ts`, `/api/generate` and every other existing route, every existing table, the web app, the Synkrave Mobile App.

## Built
- `backend/src/codegen/`:
  - `spec-schema.ts`: the short build spec. Platform neutral ("view" means page or screen). Six kinds (website, web_platform, app, website_app, agent, automation), agent and automation get their own block. Sample data only, said in every spec (`data_mode`). Capped at 12,000 characters. The server adds kind, version and data mode, the model cannot.
  - `spec-prompts.ts`, `spec-tool.ts`: prompts and the tool, derived from the schema with the same method as `kind-tools.ts`, with a drift guard that every id prefix is named in the prompt.
  - `spec-generate.ts`: the model call (output cap 6,000 tokens, a guess). A failed answer still reports the tokens it used.
  - `mode-routing.ts`: Mode A is the default, Mode B only on an explicit "blueprint" request, "kind unclear" asks the person.
  - `flags.ts`: `MODE_A_ENABLED` and `MODE_A_ALLOWLIST` (user ids or emails). Off means every `/api/build/*` path answers 404 like it does not exist.
  - `spec-store.ts` and `db/schema/build-specs.ts`: new table `build_specs`, tokens saved for every attempt, failed ones too.
- `backend/src/routes/build.ts`: `POST /api/build/route`, `POST /api/build/spec`, `GET /api/build/spec/:id`. Reuses the sign-in check, the limiters, `detectKind`, `getRunnableModel`, the Anthropic client and `failureDetail`.
- `backend/manual-sql/2026-12-06_build_specs.sql` (with a DOWN section), recorded in `baseline.sql`.
- Tests: `tests/lib/mode-a-flags.test.ts` (6), `tests/lib/build-spec.test.ts` (19), `tests/db/build-routes.test.ts` (route and database, including a test that the old detect-kind and generate routes answer the same with Mode A off and on).
- Decisions taken: Mode A prompt limit proposed at 4,000 characters (open decision 7, owner may lower). Version 1 is "frontend only with sample data". The owner has NOT yet chosen the generated-app backend (open decision 5): the code assumes option A until he does, and he must choose before phase 10.

## Tested
- RAN in the assistant's sandbox with a small stand-in for vitest and the same zod version as the project: the 25 tests of `mode-a-flags` and `build-spec` all passed, and the tool schema was really derived for all six kinds. Also RAN: `detectKind` on the test prompts.
- RAN: strict TypeScript check (TS 6.0.3) of `flags.ts`, `spec-schema.ts`, `spec-prompts.ts`, `spec-tool.ts`, `mode-routing.ts` and `kind-tools.ts`: no errors.

## NOT tested
- `tests/db/build-routes.test.ts`, `spec-store.ts`, `build-specs.ts`, `routes/build.ts`, `spec-generate.ts`: read only. They need express, drizzle, PGlite and the Anthropic SDK, which are not installed here. CI is the first real run. If CI fails, send me the file name first.
- The SQL (baseline.sql and the migration file) never ran on a real Postgres, so a typo there would fail the existing migrations test and the new route test.
- The real model call (does the model fill the spec well, does it fit 100 seconds, what it costs). Needs the phase 8 run.
- Existing tests: not run here. The only existing files touched are listed above and the changes are an `export`, a mount line and SQL.

## Open problems
- Phase 10 is gated: it needs the phase 8 measured numbers (open decision 12) and the owner's choice for the generated-app backend (decision 5) and the Mode A model (decision 13).
- To try Mode A for real the owner must: run the SQL in Neon, set `MODE_A_ENABLED=1` and `MODE_A_ALLOWLIST=<his email>` in the backend project, and have Anthropic credit. Nothing needs to be done otherwise.
- The spec's output cap (6,000 tokens) and its 12,000 character limit are guesses until the first real run.
- No screen exists yet. Web and mobile screens arrive together from phase 11 (parity rule).

Phase 9 complete. Phase 10 is gated: send the phase 8 run results first, then write next.
