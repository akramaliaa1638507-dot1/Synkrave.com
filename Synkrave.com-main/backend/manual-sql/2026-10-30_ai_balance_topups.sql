-- 2026-10-30: admin-entered AI provider top-ups, for the "AI balance" card in Admin: Stats.
-- Run each statement on its own, because the Neon Query editor accepts only one command at a time.

CREATE TABLE IF NOT EXISTS ai_balance_topups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), amount_micro_usd bigint NOT NULL, topped_up_at timestamptz NOT NULL DEFAULT now(), note text, low_alert_sent_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT ai_balance_topups_amount_positive CHECK (amount_micro_usd > 0), CONSTRAINT ai_balance_topups_note_length CHECK (note IS NULL OR char_length(note) <= 200));

CREATE INDEX IF NOT EXISTS ai_balance_topups_at_idx ON ai_balance_topups (topped_up_at);

-- Only if you ran an earlier version of this file that had no low_alert_sent_at column:
ALTER TABLE ai_balance_topups ADD COLUMN IF NOT EXISTS low_alert_sent_at timestamptz;
