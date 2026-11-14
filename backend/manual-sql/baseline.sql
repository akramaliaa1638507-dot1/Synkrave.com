-- Synkrave baseline DDL
-- Rebuilds the full Neon structure from scratch on an EMPTY database.
-- Mirrors backend/src/db/schema/*.ts plus everything in backend/manual-sql/.
--
-- Run with psql so it executes in order and stops on the first error:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f baseline.sql
-- The Neon SQL editor runs one statement per run, so do not paste this whole file there.
--
-- NOT safe to re-run on a populated database: CREATE TYPE and CREATE TABLE here have no
-- IF NOT EXISTS guards on purpose, so a mistaken run against the live DB fails loudly
-- instead of silently doing nothing.
--
-- Deliberately absent:
--   generation_history_free_tier_template_only (removed, free tier may use any template)
-- Final enum values are created directly (no growth -> pro rename needed on a fresh DB).

BEGIN;

/* -------------------------------------------------------------------------- */
/* Enums                                                                      */
/* -------------------------------------------------------------------------- */

CREATE TYPE user_role           AS ENUM ('user', 'admin');
CREATE TYPE membership_tier     AS ENUM ('free', 'starter', 'pro', 'elite', 'enterprise');
CREATE TYPE project_status      AS ENUM ('active', 'archived');
CREATE TYPE generation_status   AS ENUM ('pending', 'completed', 'failed');
CREATE TYPE billing_provider    AS ENUM ('lemonsqueezy');
CREATE TYPE subscription_status AS ENUM ('on_trial', 'active', 'paused', 'past_due', 'unpaid', 'cancelled', 'expired');
CREATE TYPE billing_interval    AS ENUM ('month', 'year');
CREATE TYPE export_channel      AS ENUM ('github', 'bitbucket', 'download');
CREATE TYPE export_status       AS ENUM ('pending', 'completed', 'failed');
CREATE TYPE feedback_status     AS ENUM ('new', 'reviewed', 'archived');
CREATE TYPE token_grant_source  AS ENUM ('tier_allotment', 'purchase', 'admin_adjustment');

/* -------------------------------------------------------------------------- */
/* users                                                                      */
/* -------------------------------------------------------------------------- */

CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                 text NOT NULL,
  display_name          text,
  avatar_url            text,
  password_hash         text,
  google_sub            text,
  email_verified_at     timestamptz,
  role                  user_role NOT NULL DEFAULT 'user',
  tier                  membership_tier NOT NULL DEFAULT 'free',
  disabled_at           timestamptz,
  last_login_at         timestamptz,
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_google_sub_unique UNIQUE (google_sub),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT users_email_trimmed CHECK (email = btrim(email)),
  CONSTRAINT users_email_length CHECK (char_length(email) BETWEEN 3 AND 320),
  CONSTRAINT users_display_name_length CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 100),
  CONSTRAINT users_avatar_url_length CHECK (avatar_url IS NULL OR char_length(avatar_url) BETWEEN 1 AND 2048),
  CONSTRAINT users_has_credential CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL),
  CONSTRAINT users_failed_login_attempts_non_negative CHECK (failed_login_attempts >= 0)
);

/* -------------------------------------------------------------------------- */
/* sessions                                                                   */
/* -------------------------------------------------------------------------- */

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL,
  user_agent   text,
  ip_address   text,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT sessions_token_hash_sha256_hex CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT sessions_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_id_idx    ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

/* -------------------------------------------------------------------------- */
/* password_reset_otps                                                        */
/* -------------------------------------------------------------------------- */

CREATE TABLE password_reset_otps (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT password_reset_otps_code_hash_sha256_hex CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT password_reset_otps_attempts_non_negative CHECK (attempts >= 0),
  CONSTRAINT password_reset_otps_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX password_reset_otps_user_created_idx ON password_reset_otps (user_id, created_at);
CREATE INDEX password_reset_otps_expires_at_idx   ON password_reset_otps (expires_at);

/* -------------------------------------------------------------------------- */
/* projects                                                                   */
/* -------------------------------------------------------------------------- */

CREATE TABLE projects (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             text NOT NULL,
  description      text,
  status           project_status NOT NULL DEFAULT 'active',
  latest_blueprint jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT projects_description_length CHECK (description IS NULL OR char_length(description) <= 2000),
  CONSTRAINT projects_latest_blueprint_shape CHECK (
    latest_blueprint IS NULL OR (
      jsonb_typeof(latest_blueprint) = 'object'
      AND (latest_blueprint ->> 'app_name') IS NOT NULL
      AND (latest_blueprint ->> 'schema_version') IS NOT NULL
    )
  )
);

CREATE INDEX projects_user_id_idx ON projects (user_id);

/* -------------------------------------------------------------------------- */
/* generation_history                                                         */
/* -------------------------------------------------------------------------- */

CREATE TABLE generation_history (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id         uuid REFERENCES projects(id) ON DELETE SET NULL,
  template_id        text,
  tier_at_generation membership_tier NOT NULL,
  prompt             text NOT NULL,
  blueprint          jsonb,
  status             generation_status NOT NULL DEFAULT 'pending',
  error_message      text,
  error_detail       text,
  model              text,
  input_tokens       integer,
  output_tokens      integer,
  cost_micro_usd     bigint,
  edit_summary       text,
  run_cost           integer NOT NULL DEFAULT 1,
  created_at         timestamptz NOT NULL DEFAULT now(),
  completed_at       timestamptz,
  -- Live DB allows up to 4000 characters. The 1,000 custom prompt cap is enforced in
  -- backend code (MAX_CUSTOM_PROMPT_CHARS), not here.
  CONSTRAINT generation_history_prompt_length CHECK (char_length(btrim(prompt)) BETWEEN 1 AND 4000),
  CONSTRAINT generation_history_blueprint_shape CHECK (
    blueprint IS NULL OR (
      jsonb_typeof(blueprint) = 'object'
      AND (blueprint ->> 'app_name') IS NOT NULL
      AND (blueprint ->> 'schema_version') IS NOT NULL
    )
  ),
  CONSTRAINT generation_history_completed_has_blueprint CHECK (status <> 'completed' OR blueprint IS NOT NULL),
  CONSTRAINT generation_history_failed_has_error CHECK (status <> 'failed' OR error_message IS NOT NULL),
  CONSTRAINT generation_history_run_cost_range CHECK (run_cost BETWEEN 1 AND 20),
  CONSTRAINT generation_history_error_detail_length CHECK (error_detail IS NULL OR char_length(error_detail) <= 300),
  CONSTRAINT generation_history_edit_summary_length CHECK (edit_summary IS NULL OR char_length(edit_summary) <= 1000),
  CONSTRAINT generation_history_usage_non_negative CHECK (
    (input_tokens IS NULL OR input_tokens >= 0)
    AND (output_tokens IS NULL OR output_tokens >= 0)
    AND (cost_micro_usd IS NULL OR cost_micro_usd >= 0)
  )
);

CREATE INDEX generation_history_user_created_idx    ON generation_history (user_id, created_at);
CREATE INDEX generation_history_project_id_idx      ON generation_history (project_id);
CREATE INDEX generation_history_project_created_idx ON generation_history (project_id, created_at DESC);

-- One non-failed free-tier generation per user, ever.
CREATE UNIQUE INDEX generation_history_one_free_per_user_uidx
  ON generation_history (user_id)
  WHERE tier_at_generation = 'free' AND status IN ('pending', 'completed');

/* -------------------------------------------------------------------------- */
/* token_grants                                                               */
/* -------------------------------------------------------------------------- */

CREATE TABLE token_grants (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source     token_grant_source NOT NULL,
  amount     integer NOT NULL,
  remaining  integer NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  note       text,
  source_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT token_grants_source_ref_length CHECK (source_ref IS NULL OR char_length(source_ref) BETWEEN 1 AND 200),
  CONSTRAINT token_grants_amount_positive CHECK (amount > 0),
  CONSTRAINT token_grants_remaining_range CHECK (remaining >= 0 AND remaining <= amount),
  CONSTRAINT token_grants_expiry_after_grant CHECK (expires_at > granted_at)
);

CREATE INDEX token_grants_user_active_idx ON token_grants (user_id, expires_at);

CREATE UNIQUE INDEX token_grants_source_ref_uidx
  ON token_grants (source, source_ref)
  WHERE source_ref IS NOT NULL;

/* -------------------------------------------------------------------------- */
/* generation_token_draws                                                     */
/* -------------------------------------------------------------------------- */

CREATE TABLE generation_token_draws (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id   uuid NOT NULL REFERENCES generation_history(id) ON DELETE CASCADE,
  grant_id        uuid NOT NULL REFERENCES token_grants(id) ON DELETE CASCADE,
  amount          integer NOT NULL,
  refunded_amount integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT generation_token_draws_amount_positive CHECK (amount > 0),
  CONSTRAINT generation_token_draws_refunded_range CHECK (refunded_amount >= 0 AND refunded_amount <= amount)
);

CREATE INDEX generation_token_draws_generation_idx ON generation_token_draws (generation_id);
CREATE INDEX generation_token_draws_grant_idx      ON generation_token_draws (grant_id);

/* -------------------------------------------------------------------------- */
/* subscriptions                                                              */
/* -------------------------------------------------------------------------- */

CREATE TABLE subscriptions (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider                  billing_provider NOT NULL DEFAULT 'lemonsqueezy',
  provider_customer_id      text NOT NULL,
  provider_subscription_id  text NOT NULL,
  provider_variant_id       text NOT NULL,
  tier                      membership_tier NOT NULL,
  status                    subscription_status NOT NULL,
  billing_interval          billing_interval NOT NULL,
  cancelled                 boolean NOT NULL DEFAULT false,
  trial_ends_at             timestamptz,
  renews_at                 timestamptz,
  ends_at                   timestamptz,
  last_payment_currency     text,
  last_payment_amount_minor bigint,
  provider_updated_at       timestamptz NOT NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_paid_tier_only CHECK (tier <> 'free'),
  CONSTRAINT subscriptions_last_payment_currency_iso4217 CHECK (last_payment_currency IS NULL OR last_payment_currency ~ '^[A-Z]{3}$'),
  CONSTRAINT subscriptions_last_payment_amount_non_negative CHECK (last_payment_amount_minor IS NULL OR last_payment_amount_minor >= 0),
  CONSTRAINT subscriptions_last_payment_pair CHECK ((last_payment_currency IS NULL) = (last_payment_amount_minor IS NULL))
);

CREATE UNIQUE INDEX subscriptions_provider_subscription_uidx ON subscriptions (provider, provider_subscription_id);
CREATE INDEX subscriptions_user_id_idx           ON subscriptions (user_id);
CREATE INDEX subscriptions_provider_customer_idx ON subscriptions (provider, provider_customer_id);

/* -------------------------------------------------------------------------- */
/* webhook_events                                                             */
/* -------------------------------------------------------------------------- */

CREATE TABLE webhook_events (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider          billing_provider NOT NULL DEFAULT 'lemonsqueezy',
  provider_event_id text NOT NULL,
  event_type        text NOT NULL,
  payload           jsonb NOT NULL,
  attempts          integer NOT NULL DEFAULT 0,
  processed_at      timestamptz,
  processing_error  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT webhook_events_attempts_non_negative CHECK (attempts >= 0),
  CONSTRAINT webhook_events_payload_is_object CHECK (jsonb_typeof(payload) = 'object')
);

CREATE UNIQUE INDEX webhook_events_provider_event_uidx ON webhook_events (provider, provider_event_id);
CREATE INDEX webhook_events_unprocessed_idx ON webhook_events (created_at) WHERE processed_at IS NULL;

/* -------------------------------------------------------------------------- */
/* export_history                                                             */
/* -------------------------------------------------------------------------- */

CREATE TABLE export_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id    uuid REFERENCES projects(id) ON DELETE SET NULL,
  generation_id uuid REFERENCES generation_history(id) ON DELETE SET NULL,
  channel       export_channel NOT NULL,
  status        export_status NOT NULL DEFAULT 'pending',
  destination   text,
  error_message text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  CONSTRAINT export_history_remote_has_destination CHECK (channel = 'download' OR destination IS NOT NULL),
  CONSTRAINT export_history_failed_has_error CHECK (status <> 'failed' OR error_message IS NOT NULL)
);

CREATE INDEX export_history_user_created_idx ON export_history (user_id, created_at);

/* -------------------------------------------------------------------------- */
/* feedback                                                                   */
/* -------------------------------------------------------------------------- */

CREATE TABLE feedback (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid REFERENCES users(id) ON DELETE SET NULL,
  tier_at_submission membership_tier NOT NULL,
  rating             integer NOT NULL,
  comment            text,
  status             feedback_status NOT NULL DEFAULT 'new',
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedback_rating_range CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT feedback_comment_length CHECK (comment IS NULL OR char_length(btrim(comment)) BETWEEN 1 AND 2000)
);

CREATE INDEX feedback_user_id_idx        ON feedback (user_id);
CREATE INDEX feedback_created_idx        ON feedback (created_at);
CREATE INDEX feedback_status_created_idx ON feedback (status, created_at);

/* -------------------------------------------------------------------------- */
/* admin_audit_log                                                            */
/* -------------------------------------------------------------------------- */

CREATE TABLE admin_audit_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_email    text NOT NULL,
  action         text NOT NULL,
  target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  target_email   text,
  before_state   jsonb,
  after_state    jsonb,
  reason         text,
  ip_address     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_audit_log_reason_length CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 300),
  CONSTRAINT admin_audit_log_action_length CHECK (char_length(action) BETWEEN 1 AND 80)
);

CREATE INDEX admin_audit_log_created_idx ON admin_audit_log (created_at);
CREATE INDEX admin_audit_log_target_idx  ON admin_audit_log (target_user_id, created_at);

/* -------------------------------------------------------------------------- */
/* git_connections                                                            */
/* -------------------------------------------------------------------------- */

CREATE TABLE git_connections (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider        text NOT NULL,
  account_login   text NOT NULL,
  encrypted_token text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz,
  CONSTRAINT git_connections_provider_valid CHECK (provider IN ('github', 'bitbucket')),
  CONSTRAINT git_connections_account_login_length CHECK (char_length(btrim(account_login)) BETWEEN 1 AND 100),
  CONSTRAINT git_connections_token_format CHECK (encrypted_token ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$')
);

CREATE UNIQUE INDEX git_connections_user_provider_uidx ON git_connections (user_id, provider);

/* -------------------------------------------------------------------------- */
/* vercel_connections                                                         */
/* -------------------------------------------------------------------------- */

CREATE TABLE vercel_connections (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_login   text NOT NULL,
  team_id         text,
  encrypted_token text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz,
  CONSTRAINT vercel_connections_account_login_length CHECK (char_length(btrim(account_login)) BETWEEN 1 AND 100),
  CONSTRAINT vercel_connections_team_id_format CHECK (team_id IS NULL OR team_id ~ '^team_[A-Za-z0-9]+$'),
  CONSTRAINT vercel_connections_token_format CHECK (encrypted_token ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$')
);

CREATE UNIQUE INDEX vercel_connections_user_uidx ON vercel_connections (user_id);

/* -------------------------------------------------------------------------- */
/* helper_chat_usage                                                          */
/* -------------------------------------------------------------------------- */

CREATE TABLE helper_chat_usage (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day            date NOT NULL,
  message_count  integer NOT NULL DEFAULT 0,
  input_tokens   bigint NOT NULL DEFAULT 0,
  output_tokens  bigint NOT NULL DEFAULT 0,
  cost_micro_usd bigint NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day),
  CONSTRAINT helper_chat_usage_counts_nonnegative CHECK (
    message_count >= 0 AND input_tokens >= 0 AND output_tokens >= 0 AND cost_micro_usd >= 0
  )
);

CREATE INDEX helper_chat_usage_day_idx ON helper_chat_usage (day);

/* -------------------------------------------------------------------------- */
/* edit_proposals                                                             */
/* -------------------------------------------------------------------------- */

CREATE TABLE edit_proposals (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  base_revision  integer NOT NULL,
  revision       integer NOT NULL,
  instruction    text NOT NULL,
  model          text NOT NULL,
  kind           text NOT NULL,
  blueprint      jsonb NOT NULL,
  summary        text NOT NULL DEFAULT '',
  applied        integer NOT NULL DEFAULT 0,
  input_tokens   integer NOT NULL,
  output_tokens  integer NOT NULL,
  cost_micro_usd bigint NOT NULL,
  credits        integer NOT NULL,
  status         text NOT NULL DEFAULT 'open',
  generation_id  uuid REFERENCES generation_history(id) ON DELETE SET NULL,
  claimed_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  decided_at     timestamptz,
  CONSTRAINT edit_proposals_status_valid CHECK (status IN ('open', 'accepting', 'accepted', 'rejected', 'stale', 'expired')),
  CONSTRAINT edit_proposals_revisions_positive CHECK (base_revision > 0 AND revision > 0),
  CONSTRAINT edit_proposals_usage_non_negative CHECK (input_tokens >= 0 AND output_tokens >= 0 AND cost_micro_usd >= 0 AND credits >= 0),
  CONSTRAINT edit_proposals_instruction_length CHECK (char_length(btrim(instruction)) BETWEEN 1 AND 4000)
);

CREATE UNIQUE INDEX edit_proposals_one_active_per_project_uidx ON edit_proposals (project_id) WHERE status IN ('open', 'accepting');
CREATE INDEX edit_proposals_user_created_idx ON edit_proposals (user_id, created_at);

COMMIT;

/* -------------------------------------------------------------------------- */
/* Migration record: a new database is up to date with every file in manual-sql/ */
/* Keep the INSERT in step with the files in manual-sql/ (a test checks it).    */
/* -------------------------------------------------------------------------- */
CREATE TABLE schema_migrations (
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

/* -------------------------------------------------------------------------- */
/* Post-run sanity checks (run separately)                                    */
/* -------------------------------------------------------------------------- */
-- Expect 17 tables:
-- SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
-- Expect 0 rows (the removed constraint must not exist):
-- SELECT conname FROM pg_constraint WHERE conname = 'generation_history_free_tier_template_only';
