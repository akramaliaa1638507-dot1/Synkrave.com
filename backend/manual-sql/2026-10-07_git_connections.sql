-- Saved GitHub / Bitbucket connections. Mirrors `gitConnections` in
-- backend/src/db/schema/git-connections.ts.
--
-- Safe to run more than once. Run it in the Neon SQL Editor, against the same database
-- your backend's DATABASE_URL points to.
--
-- This is ONE statement on purpose: the Vercel / Neon Query tool rejects several statements
-- in one run ("cannot insert multiple commands into a prepared statement"). The unique
-- (user_id, provider) rule is therefore a table constraint instead of a separate index.
--
-- `encrypted_token` holds the access token AFTER encryption (lib/secret-box.ts, keyed by the
-- GIT_TOKEN_SECRET environment variable). The plain token is never stored.
-- ON DELETE CASCADE keeps account deletion (DELETE /auth/me) working.

create table if not exists git_connections (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  provider        text not null,
  account_login   text not null,
  encrypted_token text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  constraint git_connections_user_provider_uidx unique (user_id, provider),
  constraint git_connections_provider_valid check (provider in ('github', 'bitbucket')),
  constraint git_connections_account_login_length check (char_length(btrim(account_login)) between 1 and 100),
  constraint git_connections_token_format check (encrypted_token ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$')
);
