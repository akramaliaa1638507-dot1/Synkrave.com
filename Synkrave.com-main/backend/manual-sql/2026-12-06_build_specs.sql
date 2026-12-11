-- Phase 9 (Mode A): one row per attempt to make the SHORT build spec of a build (pages or screens,
-- data types, key features). Mirrors `buildSpecs` in backend/src/db/schema/build-specs.ts.
-- A new table only. No existing table, column or constraint is touched.
--
-- status is 'ready' (spec is set) or 'failed' (spec is null; the tokens of the failed call are kept).
-- Tokens only, no dollars: cost is worked out from backend/src/config/models.ts when needed.
--
-- Mode A is switched OFF by default (env MODE_A_ENABLED). Nothing reads this table until it is
-- switched on, so it is safe to run this file at any time before that.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately, then run the last INSERT so the migration record knows about it.

CREATE TABLE IF NOT EXISTS build_specs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind text NOT NULL, prompt text NOT NULL, spec jsonb, status text NOT NULL, error_detail text, model text NOT NULL, input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT build_specs_kind_valid CHECK (kind IN ('website', 'automation', 'agent', 'app', 'website_app', 'web_platform')), CONSTRAINT build_specs_prompt_length CHECK (char_length(prompt) BETWEEN 1 AND 4000), CONSTRAINT build_specs_status_valid CHECK (status IN ('ready', 'failed')), CONSTRAINT build_specs_status_matches_spec CHECK ((status = 'ready' AND spec IS NOT NULL) OR (status = 'failed' AND spec IS NULL)), CONSTRAINT build_specs_spec_is_object CHECK (spec IS NULL OR (jsonb_typeof(spec) = 'object' AND spec->>'spec_version' = '1')), CONSTRAINT build_specs_error_detail_length CHECK (error_detail IS NULL OR char_length(error_detail) <= 300), CONSTRAINT build_specs_tokens_nonnegative CHECK (input_tokens >= 0 AND output_tokens >= 0));

CREATE INDEX IF NOT EXISTS build_specs_user_created_idx ON build_specs (user_id, created_at);

-- Record that this file has run (skip this if you use `npm run migrate -- --apply`, which records it itself):
INSERT INTO schema_migrations (filename, note) VALUES ('2026-12-06_build_specs.sql', 'run by hand in the Neon editor') ON CONFLICT (filename) DO NOTHING;

-- DOWN (reversal, NOT run automatically; only if Mode A is never to be used and the table is empty or not wanted):
-- DROP TABLE IF EXISTS build_specs;
-- DELETE FROM schema_migrations WHERE filename = '2026-12-06_build_specs.sql';
