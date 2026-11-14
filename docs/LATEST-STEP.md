# LATEST STEP (read this first)

Phase 4, step 4: a record of which hand-written SQL files have run (table `schema_migrations` and a small runner).
Status: Delivered 2026-11-14. NOT run anywhere yet: no CI has seen this code.
Step 2 is done (backend-tests #121 green, commit 147bee0). Step 3 (web-frontend) is waiting for the owner to approve a mockup. Step 5 needs an owner decision. Step 6 needs Anthropic credit.
When the next step starts, this file moves into docs/history/ as `phase-4-step-4-schema-migrations.md`.

## What changed (backend only)
New:
- src/db/migrations.ts: pure logic. Lists files named YYYY-MM-DD_name.sql in manual-sql/ (never baseline.sql), checksums them, plans what is pending, applies each pending file in its own transaction and records it, or records files as already applied (baseline).
- src/migrate.ts: the script. `npm run migrate` shows status only. `ALLOW_MIGRATE=yes npm run migrate -- --baseline` records all current files without running them. `ALLOW_MIGRATE=yes npm run migrate -- --apply` runs the files that have no record.
- manual-sql/2026-11-14_schema_migrations.sql: the table and one INSERT listing the 12 files that were already applied by hand (and itself). For the existing Neon database.
- tests/db/migrations.test.ts: 9 tests on PGlite (a real Postgres in the test).
Changed:
- manual-sql/baseline.sql: a NEW database gets the table and the 13 rows too. Table count in its sanity check is now 17.
- package.json: one new script, `migrate`. No dependency changed.

## Safety rules built in
- `--apply` refuses when the table is empty but files exist (an existing database that was never baselined). Otherwise old files could run a second time.
- A failing file is rolled back completely and the run stops. Nothing after it runs.
- Status warns when an applied file was edited later, or a recorded file is gone.
- A test builds a database from baseline.sql and checks that every file in manual-sql/ is recorded. If you add a new SQL file and forget baseline.sql, that test fails.

## Verified
- Read only. NOT run: install, typecheck, lint, tests, the script against any database.
- Most likely first CI problems: a TypeScript type in src/migrate.ts (the postgres.js `unsafe` and `begin` types), or the PGlite transaction in the tests.

## Owner steps
1. Upload with `repo-update`, check backend-tests. If red, send the log (I name the file first).
2. Later, when you want the record on the real database (not urgent, nothing depends on it): open the Neon SQL editor, run the first statement of manual-sql/2026-11-14_schema_migrations.sql (CREATE TABLE), then run the second (INSERT). One statement per run.
3. From then on, every new SQL file you add to manual-sql/ must also be added to the INSERT list in baseline.sql (the test reminds you), and applied with the Neon editor as before or with `npm run migrate -- --apply`.
