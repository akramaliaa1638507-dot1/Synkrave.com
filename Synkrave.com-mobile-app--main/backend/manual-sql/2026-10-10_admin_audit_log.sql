-- Admin panel step 1: append-only record of admin actions.
-- Mirrors `adminAuditLog` in backend/src/db/schema/admin-audit.ts.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately.
--
-- actor_email and target_email are snapshots, so the log still says who and whom after an
-- account is deleted (the user ids go to null through ON DELETE SET NULL).
-- There is deliberately no trigger blocking UPDATE: the SET NULL foreign keys are performed
-- as updates by Postgres, so a trigger would break "Delete account". The API simply has no
-- route that edits or deletes audit rows.

-- 1. Table
create table if not exists admin_audit_log (
  id              uuid primary key default gen_random_uuid(),
  actor_id        uuid references users(id) on delete set null,
  actor_email     text not null,
  action          text not null,
  target_user_id  uuid references users(id) on delete set null,
  target_email    text,
  before_state    jsonb,
  after_state     jsonb,
  reason          text,
  ip_address      text,
  created_at      timestamptz not null default now(),
  constraint admin_audit_log_reason_length check (reason is null or char_length(btrim(reason)) between 1 and 300),
  constraint admin_audit_log_action_length check (char_length(action) between 1 and 80)
);

-- 2. Newest first
create index if not exists admin_audit_log_created_idx on admin_audit_log (created_at);

-- 3. History of one user
create index if not exists admin_audit_log_target_idx on admin_audit_log (target_user_id, created_at);
