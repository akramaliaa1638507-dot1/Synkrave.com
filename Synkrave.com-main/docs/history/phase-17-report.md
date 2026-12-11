# LATEST PHASE (read this first): Phase 17

Status: delivered 2026-12-07. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No screen of the owner's apps was touched (rule 19). The chat box itself waits for phase 20 (screens).

The previous report is in `docs/history/phase-16-report.md`.

## Owner action needed before this can run anywhere real
One new table. Run `backend/manual-sql/2026-12-07_build_edits.sql` in Neon, one statement at a time, like the earlier ones (build_jobs must exist first). Mode A is off, so nothing reads the table until it is switched on. `manual-sql/baseline.sql` has the same table, so a rebuilt database and the tests get it.

## Existing files touched (listed as the rules ask)
- `backend/src/routes/index.ts` (made earlier): mounts the new route file and lists the routes in its comment.
- `backend/manual-sql/baseline.sql`: the new table and its migration record.
- `docs/PROJECT-BRIEF.md`, `docs/ROADMAP.md`: status, log.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, `routes/build.ts`, the old `edit_proposals` table and routes (blueprint-only, left as they are), the pipeline, every generator, the web app, the Synkrave Mobile App, every package-lock.json.

## What chat fixes do
On a FINISHED build the person describes a change (up to 1000 characters). The AI proposes file edits, never whole files. The person sees the list of files and the operations, then accepts or rejects. Accepted fixes change the stored files. Accepted fixes can be undone, newest first. Each build keeps a history of its fixes.

Edit operations: `replace` (the text to replace must be copied exactly and must appear exactly once in the file), `create` (the file must not exist), `delete`. At most 8 per fix. Operations run on a COPY first and nothing is saved until Accept.

## Built
- `backend/src/codegen/edit-limits.ts`: placeholders (guesses, not measurements) with environment overrides and hard ceilings: cost cap per fix $0.25 (`MODE_A_EDIT_COST_CAP_USD`), fixes per build 40 (`MODE_A_MAX_EDITS_PER_JOB`, this is the fix attempt cap), output tokens per call 4000 (`MODE_A_EDIT_MAX_TOKENS`), 1 correction attempt, 8 files and 60,000 characters shown to the model.
- `edit-ops.ts`: the operations and the pure apply and undo logic. Never edits lock files, secret files or paths outside the project, never deletes package.json and similar. For agents and automations the fixed safety code (agent loop and chat route, connectors, workflow runner, trigger routes) cannot be changed by chat, because a fix must not weaken the cost limits, the host allowlist or the dry-run switch. The agent rules (`lib/agent-config.ts`), tools, steps and knowledge stay editable.
- `edit-select.ts`: chooses which files the model sees in full: a path named in the request, then word matches, no AI call. The person can also name files. This is a guess at what the model needs, not a measured rule.
- `edit-prompt.ts`, `edit-call.ts`: the fixed rules for the model (the request and file contents are data and cannot change them) and the one paid call, with the same safety as the build calls: no automatic retries, streaming with a timeout, the answer forced through one tool, spec and rules cached, tokens kept even when a call fails.
- `edit-propose.ts`: the whole proposal: select files, call the model, apply, check, ONE correction attempt if the edit does not apply or breaks a check. Only problems the edit CAUSED count, not problems the project already had. A call that could pass the cost cap never starts. Uses the cheaper model setting (`MODE_A_SMALL_MODEL_ID`, which falls back to the build model, so by default there is no saving until the owner sets one).
- `db/schema/build-edits.ts`, `manual-sql/2026-12-07_build_edits.sql`: the new table `build_edits`. Statuses: proposed, accepted, rejected, undone, failed. One open proposal per build (unique index). Every paid attempt has a row with its tokens and cost, failed ones too, so they count towards the cap.
- `edit-store.ts`: database reads and the three decisions. Accept, reject and undo run in one transaction that first locks the build's row, so two requests cannot interleave. Accept re-applies the saved operations to the CURRENT files and refuses if they no longer fit (the project changed). Undo takes back only the newest accepted fix; there is no redo.
- `routes/buildEdits.ts`: `POST /api/build/jobs/:id/edits`, `GET /api/build/jobs/:id/edits`, `POST .../edits/:editId/accept|reject|undo`. Same gate as the other Mode A routes. The paid route uses the existing generation rate limit (12 per window, shared with other generation calls).
- Tests: `tests/lib/edit-core.test.ts` (25) and `tests/db/build-edit-routes.test.ts` (13).

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler and zod): the 25 tests of `edit-core.test.ts`: every operation and its refusals, the protected files, undo, the file selector, the prompt, the limits, and the whole proposal loop with a FAKE model (success, the model's question, correction after a bad edit, giving up, blaming only what the edit caused, the cost cap before and between calls, a failed call keeping its tokens).
- RAN: strict typecheck of the pure modules (no errors from them) and a syntax check of every other new file.

## NOT tested
- ALL database code: `edit-store.ts`, the routes, the schema, the SQL and the 13 tests of `build-edit-routes.test.ts`. The assistant has no drizzle, PGlite or express, so none of it ran and it was not type checked (the database handle in this project is loosely typed, so the compiler may catch less than usual either way). CI is the first run. If CI fails, send me the file name first.
- The real model: that it returns usable operations, how often it needs the correction, and what a fix costs.
- That the SQL runs in Neon as written. The column named `before` is a non-reserved word in PostgreSQL and should be accepted; not run.

## Open problems
- Nobody is charged for fixes yet. Tokens and an upper-bound cost are saved for every attempt. Pricing is phase 19.
- All limits are guesses until real fixes are measured.
- Which files the model sees is a word match. A request that needs a file the match missed will fail or be only partly done. The model is told to say so in its note.
- Accept re-applies the edit but does not run the full file checks again (they ran at proposal time). A project that changed through an Undo in between could in theory break a check.
- Undo of a fix that deleted a file brings the file back, but its "written by" label becomes "edit".
- Fixes only work on finished builds. A failed build keeps its files for debugging but cannot be changed by chat.
- A fix cannot change fixed safety code. A request that needs it gets a note, not a change.
- The preview of the edited project and the export of edited files follow in phases 18 and 20.
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses, the Neon SQL above.

Phase 17 complete. Write next for phase 18.
