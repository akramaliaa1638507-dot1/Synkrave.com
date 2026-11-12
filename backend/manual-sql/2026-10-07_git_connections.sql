-- Phase 3: saved GitHub / Bitbucket connections.
-- Mirrors `gitConnections` in backend/src/db/schema/git-connections.ts.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately.
--
-- encrypted_token holds the token after lib/secret-box.ts ("v1.<iv>.<tag>.<data>"). The plain
-- token is never stored. The token CHECK uses [.] instead of an escaped dot on purpose.

-- 1. Table
create table if not exists git_connections (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  provider        text not null,
  account_login   text not null,
  encrypted_token text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  constraint git_connections_provider_valid check (provider in ('github', 'bitbucket')),
  constraint git_connections_account_login_length check (char_length(btrim(account_login)) between 1 and 100),
  constraint git_connections_token_format check (encrypted_token ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$')
);

-- 2. One connection per person per provider
create unique index if not exists git_connections_user_provider_uidx
  on git_connections (user_id, provider);

-- Verification (run each separately).
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns
--   WHERE table_name = 'git_connections' ORDER BY ordinal_position;
-- SELECT conname FROM pg_constraint WHERE conrelid = 'git_connections'::regclass ORDER BY conname;
-- SELECT indexname FROM pg_indexes WHERE tablename = 'git_connections';
