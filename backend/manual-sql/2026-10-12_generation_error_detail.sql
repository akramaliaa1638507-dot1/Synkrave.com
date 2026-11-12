-- Admin Step 8: keep the real reason a generation failed.
-- Adds generation_history.error_detail (admin-only, never sent to the app) holding a short note such as
-- "generation_upstream_error: upstream 400 invalid_request_error: Your credit balance is too low ...".
-- Mirrors `errorDetail` in backend/src/db/schema/index.ts. Existing rows keep error_detail = null.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each statement
-- below separately.

-- 1. Column
ALTER TABLE generation_history
  ADD COLUMN IF NOT EXISTS error_detail text;

-- 2. Length limit (drop first so the next statement can be re-run)
ALTER TABLE generation_history
  DROP CONSTRAINT IF EXISTS generation_history_error_detail_length;

-- 3. Length limit
ALTER TABLE generation_history
  ADD CONSTRAINT generation_history_error_detail_length
  CHECK (error_detail IS NULL OR char_length(error_detail) <= 300);

-- Verification (run each separately). Expect one row each.
-- SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'generation_history' AND column_name = 'error_detail';
-- SELECT conname FROM pg_constraint WHERE conname = 'generation_history_error_detail_length';
