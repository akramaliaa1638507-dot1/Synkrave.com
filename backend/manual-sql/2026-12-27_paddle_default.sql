-- Paddle billing, part 2. Run after 2026-12-26_paddle_provider.sql has committed.
ALTER TABLE subscriptions ALTER COLUMN provider SET DEFAULT 'paddle';
ALTER TABLE webhook_events ALTER COLUMN provider SET DEFAULT 'paddle';
