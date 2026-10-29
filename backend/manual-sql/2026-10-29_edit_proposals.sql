-- Edit preview (Phase D, step 8): one row per "preview" of a chat edit. The model has already run
-- (the provider cost is ours), but nothing is saved to the project and no credits are taken until
-- the person presses Accept. Reject, a newer preview, or 30 minutes of waiting closes the row.
-- Mirrors `editProposals` in backend/src/db/schema/edit-proposals.ts.
--
-- status: open (waiting for Accept or Reject), accepting (an Accept is running right now),
--         accepted, rejected, stale (the project moved to a newer version first), expired.
-- credits is the exact amount Accept will take, worked out when the preview was made, so the
-- price the person saw is the price they pay.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately.

-- 1. Table
create table if not exists edit_proposals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,
  project_id     uuid not null references projects(id) on delete cascade,
  base_revision  integer not null,
  revision       integer not null,
  instruction    text not null,
  model          text not null,
  kind           text not null,
  blueprint      jsonb not null,
  summary        text not null default '',
  applied        integer not null default 0,
  input_tokens   integer not null,
  output_tokens  integer not null,
  cost_micro_usd bigint not null,
  credits        integer not null,
  status         text not null default 'open',
  generation_id  uuid references generation_history(id) on delete set null,
  claimed_at     timestamptz,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  decided_at     timestamptz,
  constraint edit_proposals_status_valid check (status in ('open', 'accepting', 'accepted', 'rejected', 'stale', 'expired')),
  constraint edit_proposals_revisions_positive check (base_revision > 0 and revision > 0),
  constraint edit_proposals_usage_non_negative check (input_tokens >= 0 and output_tokens >= 0 and cost_micro_usd >= 0 and credits >= 0),
  constraint edit_proposals_instruction_length check (char_length(btrim(instruction)) between 1 and 4000)
);

-- 2. At most one live preview (open or being accepted) per project
create unique index if not exists edit_proposals_one_active_per_project_uidx
  on edit_proposals (project_id) where status in ('open', 'accepting');

-- 3. Lets the cleanup of old rows and the per-user lookups stay fast
create index if not exists edit_proposals_user_created_idx on edit_proposals (user_id, created_at);

-- Verification (run each separately). Expect one row each.
-- select table_name from information_schema.tables where table_name = 'edit_proposals';
-- select indexname from pg_indexes where indexname = 'edit_proposals_one_active_per_project_uidx';
