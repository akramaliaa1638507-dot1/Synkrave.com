-- Run once in Neon BEFORE deploying the Paddle code. Run the statements one at a time:
-- a new enum value cannot be used in the same transaction that adds it.
ALTER TYPE billing_provider ADD VALUE IF NOT EXISTS 'paddle';
ALTER TABLE subscriptions ALTER COLUMN provider SET DEFAULT 'paddle';
ALTER TABLE webhook_events ALTER COLUMN provider SET DEFAULT 'paddle';
