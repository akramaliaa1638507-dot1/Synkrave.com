-- Phase 25: Paddle. Run in Neon BEFORE deploying this code, ONE statement per run. Safe to run twice.
-- The column default of "provider" is left as it is: the code always writes the provider itself.

ALTER TYPE billing_provider ADD VALUE IF NOT EXISTS 'paddle';

ALTER TABLE token_grants ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
