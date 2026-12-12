-- Phase 19 part 2 (Mode A): the credit ledger for builds and chat fixes.
-- build_charges is one charge (reserved, then settled or refunded). build_charge_draws records which token
-- grants the credits came from, so a refund goes back to the same grants.
-- Mirrors `buildCharges` and `buildChargeDraws` in backend/src/db/schema/build-charges.ts.
-- New tables only. No existing table, column or constraint is touched. Needs build_jobs
-- (2026-12-06_build_jobs.sql) and token_grants to exist first.
--
-- Nothing writes to these tables unless the environment switch MODE_A_CHARGING is on (it is off by default),
-- and Mode A itself is off by default (MODE_A_ENABLED). Running this file changes nothing for anyone.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each statement below
-- separately, then run the last INSERT so the migration record knows about it.

CREATE TABLE IF NOT EXISTS build_charges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, job_id uuid NOT NULL REFERENCES build_jobs(id) ON DELETE CASCADE, kind text NOT NULL, status text NOT NULL, reserved_credits integer NOT NULL, charged_credits integer, usd_per_credit double precision NOT NULL, margin double precision NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), settled_at timestamptz, CONSTRAINT build_charges_kind_valid CHECK (kind IN ('build', 'fix')), CONSTRAINT build_charges_status_valid CHECK (status IN ('reserved', 'settled', 'refunded')), CONSTRAINT build_charges_reserved_positive CHECK (reserved_credits > 0), CONSTRAINT build_charges_pricing_positive CHECK (usd_per_credit > 0 AND margin > 0), CONSTRAINT build_charges_charged_range CHECK (charged_credits IS NULL OR (charged_credits >= 0 AND charged_credits <= reserved_credits)), CONSTRAINT build_charges_state_consistent CHECK ((status = 'reserved' AND charged_credits IS NULL AND settled_at IS NULL) OR (status = 'settled' AND charged_credits IS NOT NULL AND settled_at IS NOT NULL) OR (status = 'refunded' AND charged_credits = 0 AND settled_at IS NOT NULL)));

CREATE INDEX IF NOT EXISTS build_charges_job_idx ON build_charges (job_id);

CREATE INDEX IF NOT EXISTS build_charges_user_status_idx ON build_charges (user_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS build_charges_one_build_per_job_uidx ON build_charges (job_id) WHERE kind = 'build';

CREATE TABLE IF NOT EXISTS build_charge_draws (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), charge_id uuid NOT NULL REFERENCES build_charges(id) ON DELETE CASCADE, grant_id uuid NOT NULL REFERENCES token_grants(id) ON DELETE CASCADE, amount integer NOT NULL, refunded_amount integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT build_charge_draws_amount_positive CHECK (amount > 0), CONSTRAINT build_charge_draws_refunded_range CHECK (refunded_amount >= 0 AND refunded_amount <= amount));

CREATE INDEX IF NOT EXISTS build_charge_draws_charge_idx ON build_charge_draws (charge_id);

CREATE UNIQUE INDEX IF NOT EXISTS build_charge_draws_charge_grant_uidx ON build_charge_draws (charge_id, grant_id);

-- Record that this file has run (skip this if you use `npm run migrate -- --apply`, which records it itself):
INSERT INTO schema_migrations (filename, note) VALUES ('2026-12-08_build_charges.sql', 'run by hand in the Neon editor') ON CONFLICT (filename) DO NOTHING;

-- DOWN (reversal, NOT run automatically; only if charging for builds is never to be used):
-- DROP TABLE IF EXISTS build_charge_draws;
-- DROP TABLE IF EXISTS build_charges;
-- DELETE FROM schema_migrations WHERE filename = '2026-12-08_build_charges.sql';
