-- Phase 3: chat edit history.
-- Adds the AI's one-line summary of each chat edit to generation_history, plus an index so a
-- project's edit history loads quickly. Mirrors `editSummary` in backend/src/db/schema/index.ts.
--
-- Safe to run more than once. No existing data is changed.
-- The Neon Query editor runs ONE statement per run: run each statement below separately.

-- 1. Column
ALTER TABLE generation_history
  ADD COLUMN IF NOT EXISTS edit_summary text;

-- 2. Length limit (drop first so this statement can be re-run)
ALTER TABLE generation_history
  DROP CONSTRAINT IF EXISTS generation_history_edit_summary_length;

-- 3. Length limit
ALTER TABLE generation_history
  ADD CONSTRAINT generation_history_edit_summary_length
  CHECK (edit_summary IS NULL OR char_length(edit_summary) <= 1000);

-- 4. Index for the project's history list
CREATE INDEX IF NOT EXISTS generation_history_project_created_idx
  ON generation_history (project_id, created_at DESC);

-- Verification (run each separately). Expect one row each.
-- SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'generation_history' AND column_name = 'edit_summary';
-- SELECT conname FROM pg_constraint WHERE conname = 'generation_history_edit_summary_length';
-- SELECT indexname FROM pg_indexes WHERE indexname = 'generation_history_project_created_idx';
