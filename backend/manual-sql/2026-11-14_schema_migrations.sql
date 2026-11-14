-- Migration record (Phase 4, step 4): one row per hand-written SQL file that has run on this database.
-- Run this ONCE on the existing Neon database. The Neon Query editor runs ONE statement per run:
-- run the CREATE TABLE first, then the INSERT. Both are safe to run more than once.
-- The files listed in the INSERT are the ones that were already applied by hand before this record
-- existed (this file is listed too). From now on `npm run migrate` shows what has no record.
-- Mirrors SCHEMA_MIGRATIONS_DDL in backend/src/db/migrations.ts.

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   text PRIMARY KEY,
  checksum   text,
  applied_at timestamptz NOT NULL DEFAULT now(),
  note       text
);

INSERT INTO schema_migrations (filename, note) VALUES
  ('2026-09-24_password_reset_otps.sql', 'recorded when the migration record was introduced'),
  ('2026-09-26_rename_growth_to_pro.sql', 'recorded when the migration record was introduced'),
  ('2026-10-07_edit_summary.sql', 'recorded when the migration record was introduced'),
  ('2026-10-07_git_connections.sql', 'recorded when the migration record was introduced'),
  ('2026-10-07_vercel_connections.sql', 'recorded when the migration record was introduced'),
  ('2026-10-10_admin_audit_log.sql', 'recorded when the migration record was introduced'),
  ('2026-10-11_token_grant_source_ref.sql', 'recorded when the migration record was introduced'),
  ('2026-10-12_generation_error_detail.sql', 'recorded when the migration record was introduced'),
  ('2026-10-12_helper_chat_usage.sql', 'recorded when the migration record was introduced'),
  ('2026-10-12_user_avatar_url.sql', 'recorded when the migration record was introduced'),
  ('2026-10-29_edit_proposals.sql', 'recorded when the migration record was introduced'),
  ('2026-10-30_ai_balance_topups.sql', 'recorded when the migration record was introduced'),
  ('2026-11-14_schema_migrations.sql', 'recorded when the migration record was introduced')
ON CONFLICT (filename) DO NOTHING;
