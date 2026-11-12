-- Password reset OTPs. Mirrors `passwordResetOtps` in lib/db/src/schema/index.ts.
--
-- Safe to run more than once. Run it against the same database your API's DATABASE_URL
-- points to (Neon / Supabase / Vercel Postgres SQL editor, or psql).
--
-- Use this file if the repo has no lib/db/migrations folder yet. If you already keep
-- drizzle migrations, run `pnpm run db:generate` instead and skip this file.

create table if not exists password_reset_otps (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint password_reset_otps_code_hash_sha256_hex check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint password_reset_otps_attempts_non_negative check (attempts >= 0),
  constraint password_reset_otps_expiry_after_creation check (expires_at > created_at)
);

create index if not exists password_reset_otps_user_created_idx
  on password_reset_otps (user_id, created_at);

create index if not exists password_reset_otps_expires_at_idx
  on password_reset_otps (expires_at);
