-- Phase 10 (Mode A): the code generation pipeline. build_jobs is one job; build_files holds the
-- files it wrote. Mirrors `buildJobs` and `buildFiles` in backend/src/db/schema/build-jobs.ts.
-- New tables only. No existing table, column or constraint is touched. Needs build_specs
-- (2026-12-06_build_specs.sql) to exist first.
--
-- One active (pending or running) job per person is enforced by build_jobs_one_active_per_user_uidx.
-- cost_micro_usd and cost_cap_micro_usd are millionths of a dollar. cost_micro_usd is an upper bound.
--
-- Mode A is switched OFF by default (env MODE_A_ENABLED). Nothing reads these tables until it is on.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately, then run the last INSERT so the migration record knows about it.

CREATE TABLE IF NOT EXISTS build_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, spec_id uuid NOT NULL REFERENCES build_specs(id) ON DELETE CASCADE, target text NOT NULL, status text NOT NULL, stage text, model text NOT NULL, plan jsonb, groups_total integer NOT NULL DEFAULT 0, groups_done integer NOT NULL DEFAULT 0, fix_attempts integer NOT NULL DEFAULT 0, max_fix_attempts integer NOT NULL, cost_cap_micro_usd bigint NOT NULL, cost_micro_usd bigint NOT NULL DEFAULT 0, input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0, cache_write_tokens integer NOT NULL DEFAULT 0, cache_read_tokens integer NOT NULL DEFAULT 0, error_code text, error_message text, error_detail text, created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, completed_at timestamptz, CONSTRAINT build_jobs_target_valid CHECK (target IN ('web', 'expo', 'agent', 'automation')), CONSTRAINT build_jobs_status_valid CHECK (status IN ('pending', 'running', 'completed', 'failed')), CONSTRAINT build_jobs_progress_valid CHECK (groups_done >= 0 AND groups_done <= groups_total), CONSTRAINT build_jobs_attempts_valid CHECK (fix_attempts >= 0 AND max_fix_attempts >= 0), CONSTRAINT build_jobs_money_valid CHECK (cost_micro_usd >= 0 AND cost_cap_micro_usd > 0), CONSTRAINT build_jobs_tokens_nonnegative CHECK (input_tokens >= 0 AND output_tokens >= 0 AND cache_write_tokens >= 0 AND cache_read_tokens >= 0), CONSTRAINT build_jobs_error_lengths CHECK (char_length(coalesce(error_code, '')) <= 60 AND char_length(coalesce(error_message, '')) <= 500 AND char_length(coalesce(error_detail, '')) <= 300));

CREATE INDEX IF NOT EXISTS build_jobs_user_created_idx ON build_jobs (user_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS build_jobs_one_active_per_user_uidx ON build_jobs (user_id) WHERE status IN ('pending', 'running');

CREATE TABLE IF NOT EXISTS build_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES build_jobs(id) ON DELETE CASCADE, path text NOT NULL, content text NOT NULL, bytes integer NOT NULL, group_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT build_files_path_length CHECK (char_length(path) BETWEEN 1 AND 200), CONSTRAINT build_files_content_length CHECK (char_length(content) <= 100000), CONSTRAINT build_files_bytes_nonnegative CHECK (bytes >= 0));

CREATE UNIQUE INDEX IF NOT EXISTS build_files_job_path_uidx ON build_files (job_id, path);

-- Record that this file has run (skip this if you use `npm run migrate -- --apply`, which records it itself):
INSERT INTO schema_migrations (filename, note) VALUES ('2026-12-06_build_jobs.sql', 'run by hand in the Neon editor') ON CONFLICT (filename) DO NOTHING;

-- DOWN (reversal, NOT run automatically; only if Mode A is never to be used):
-- DROP TABLE IF EXISTS build_files;
-- DROP TABLE IF EXISTS build_jobs;
-- DELETE FROM schema_migrations WHERE filename = '2026-12-06_build_jobs.sql';
