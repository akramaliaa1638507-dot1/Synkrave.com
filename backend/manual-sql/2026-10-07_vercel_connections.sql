-- Phase 3: saved Vercel connection (used by the preview deploy feature).
-- Mirrors `vercelConnections` in backend/src/db/schema/vercel-connections.ts.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately.
--
-- Why not git_connections: that table only allows 'github' and 'bitbucket'. Vercel is not a Git host.
-- team_id is optional ("team_abc123"). Null means the personal account.
-- encrypted_token holds the token after lib/secret-box.ts ("v1.<iv>.<tag>.<data>"). The plain
-- token is never stored. The CHECKs avoid backslash escapes on purpose.

-- 1. Table
create table if not exists vercel_connections (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  account_login   text not null,
  team_id         text,
  encrypted_token text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  constraint vercel_connections_account_login_length check (char_length(btrim(account_login)) between 1 and 100),
  constraint vercel_connections_team_id_format check (team_id is null or team_id ~ '^team_[A-Za-z0-9]+$'),
  constraint vercel_connections_token_format check (encrypted_token ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$')
);

-- 2. One connection per person
create unique index if not exists vercel_connections_user_uidx
  on vercel_connections (user_id);

-- Verification (run each separately).
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns
--   WHERE table_name = 'vercel_connections' ORDER BY ordinal_position;
-- SELECT conname FROM pg_constraint WHERE conrelid = 'vercel_connections'::regclass ORDER BY conname;
-- SELECT indexname FROM pg_indexes WHERE tablename = 'vercel_connections';
