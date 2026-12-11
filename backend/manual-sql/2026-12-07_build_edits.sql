-- Phase 17 (Mode A): chat fixes on generated code. build_edits is one proposed fix and, for accepted
-- fixes, the saved "before" of each file, which is the version history and what Undo puts back.
-- Mirrors `buildEdits` in backend/src/db/schema/build-edits.ts.
-- New table only. No existing table, column or constraint is touched. Needs build_jobs
-- (2026-12-06_build_jobs.sql) to exist first. The old edit_proposals table is blueprint-only and is not used.
--
-- One open (proposed) fix per build is enforced by build_edits_one_open_per_job_uidx.
-- cost_micro_usd is millionths of a dollar and an upper bound.
--
-- Mode A is switched OFF by default (env MODE_A_ENABLED). Nothing reads this table until it is on.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately, then run the last INSERT so the migration record knows about it.

CREATE TABLE IF NOT EXISTS build_edits (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, job_id uuid NOT NULL REFERENCES build_jobs(id) ON DELETE CASCADE, status text NOT NULL, instruction text NOT NULL, summary text, note text, ops jsonb NOT NULL, changes jsonb NOT NULL, before jsonb, model text NOT NULL, attempts integer NOT NULL DEFAULT 1, input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0, cache_write_tokens integer NOT NULL DEFAULT 0, cache_read_tokens integer NOT NULL DEFAULT 0, cost_micro_usd bigint NOT NULL DEFAULT 0, error_code text, error_message text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, CONSTRAINT build_edits_status_valid CHECK (status IN ('proposed', 'accepted', 'rejected', 'undone', 'failed')), CONSTRAINT build_edits_instruction_length CHECK (char_length(instruction) BETWEEN 1 AND 1000), CONSTRAINT build_edits_text_lengths CHECK (char_length(coalesce(summary, '')) <= 400 AND char_length(coalesce(note, '')) <= 600 AND char_length(coalesce(error_code, '')) <= 60 AND char_length(coalesce(error_message, '')) <= 500), CONSTRAINT build_edits_ops_is_array CHECK (jsonb_typeof(ops) = 'array' AND jsonb_typeof(changes) = 'array'), CONSTRAINT build_edits_before_is_object CHECK (before IS NULL OR jsonb_typeof(before) = 'object'), CONSTRAINT build_edits_before_when_applied CHECK (status NOT IN ('accepted', 'undone') OR before IS NOT NULL), CONSTRAINT build_edits_tokens_nonnegative CHECK (input_tokens >= 0 AND output_tokens >= 0 AND cache_write_tokens >= 0 AND cache_read_tokens >= 0 AND cost_micro_usd >= 0 AND attempts >= 1));

CREATE INDEX IF NOT EXISTS build_edits_job_created_idx ON build_edits (job_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS build_edits_one_open_per_job_uidx ON build_edits (job_id) WHERE status = 'proposed';

-- Record that this file has run (skip this if you use `npm run migrate -- --apply`, which records it itself):
INSERT INTO schema_migrations (filename, note) VALUES ('2026-12-07_build_edits.sql', 'run by hand in the Neon editor') ON CONFLICT (filename) DO NOTHING;

-- DOWN (reversal, NOT run automatically; only if chat fixes are never to be used):
-- DROP TABLE IF EXISTS build_edits;
-- DELETE FROM schema_migrations WHERE filename = '2026-12-07_build_edits.sql';
