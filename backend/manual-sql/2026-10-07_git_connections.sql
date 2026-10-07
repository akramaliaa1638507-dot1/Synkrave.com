-- Phase 3: chat edit history
-- Adds the AI's one-line summary of each chat edit to generation_history,
-- plus an index so a project's edit history loads quickly.
-- Safe to run more than once. No existing data is changed.

BEGIN;

ALTER TABLE generation_history
  ADD COLUMN IF NOT EXISTS edit_summary text;

ALTER TABLE generation_history
  DROP CONSTRAINT IF EXISTS generation_history_edit_summary_length;

ALTER TABLE generation_history
  ADD CONSTRAINT generation_history_edit_summary_length
  CHECK (edit_summary IS NULL OR char_length(edit_summary) <= 1000);

CREATE INDEX IF NOT EXISTS generation_history_project_created_idx
  ON generation_history (project_id, created_at DESC);

COMMIT;
