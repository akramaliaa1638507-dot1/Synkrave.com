-- Paddle billing, part 1. A new enum value cannot be used in the transaction that adds it,
-- so the column defaults are changed in the next file.
ALTER TYPE billing_provider ADD VALUE IF NOT EXISTS 'paddle';
