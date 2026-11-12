-- Admin/billing step 7: make token grants idempotent per payment.
-- Adds token_grants.source_ref and a unique index on (source, source_ref), so the same Lemon
-- Squeezy invoice can never grant tokens twice, even if its webhook is redelivered or reprocessed.
-- Mirrors `sourceRef` in backend/src/db/schema/index.ts.
--
-- Safe to run more than once. Existing rows keep source_ref = null and are untouched.
-- The Neon Query editor runs ONE statement per run: run each statement below separately.

-- 1. Column
ALTER TABLE token_grants
  ADD COLUMN IF NOT EXISTS source_ref text;

-- 2. Length limit (drop first so this statement can be re-run)
ALTER TABLE token_grants
  DROP CONSTRAINT IF EXISTS token_grants_source_ref_length;

-- 3. Length limit
ALTER TABLE token_grants
  ADD CONSTRAINT token_grants_source_ref_length
  CHECK (source_ref IS NULL OR char_length(source_ref) BETWEEN 1 AND 200);

-- 4. One grant per (source, source_ref). Rows with a null source_ref are not constrained.
CREATE UNIQUE INDEX IF NOT EXISTS token_grants_source_ref_uidx
  ON token_grants (source, source_ref)
  WHERE source_ref IS NOT NULL;

-- Verification (run each separately). Expect one row each.
-- SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'token_grants' AND column_name = 'source_ref';
-- SELECT conname FROM pg_constraint WHERE conname = 'token_grants_source_ref_length';
-- SELECT indexname FROM pg_indexes WHERE indexname = 'token_grants_source_ref_uidx';
