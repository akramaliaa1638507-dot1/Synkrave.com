-- Phase 27: self-serve plan upgrade. Run in Neon BEFORE deploying this code, ONE statement per run. Safe to run twice.

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS upgrade_from_price_id text;

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS upgrade_to_price_id text;

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS upgrade_requested_at timestamptz;
