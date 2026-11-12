-- Helper chatbot step 1: one row per user per day, counting the free helper-chat messages used.
-- Mirrors `helperChatUsage` in backend/src/db/schema/helper-chat.ts.
--
-- The chatbot is free for users, so the daily limit (set in backend/src/config/helper-knowledge.ts)
-- is what protects the AI provider bill. The route raises message_count with one atomic
-- "insert ... on conflict do update ... where message_count < limit" statement, so two messages
-- sent at the same moment can never get past the limit.
-- input_tokens, output_tokens and cost_micro_usd add up what the day's answers actually cost,
-- for the admin Stats screen later. Days are UTC calendar days.
--
-- Safe to run more than once. The Neon Query editor runs ONE statement per run: run each
-- statement below separately.

-- 1. Table
create table if not exists helper_chat_usage (
  user_id        uuid not null references users(id) on delete cascade,
  day            date not null,
  message_count  integer not null default 0,
  input_tokens   bigint not null default 0,
  output_tokens  bigint not null default 0,
  cost_micro_usd bigint not null default 0,
  updated_at     timestamptz not null default now(),
  primary key (user_id, day),
  constraint helper_chat_usage_counts_nonnegative check (
    message_count >= 0 and input_tokens >= 0 and output_tokens >= 0 and cost_micro_usd >= 0
  )
);

-- 2. Lets the admin Stats screen add up one day quickly
create index if not exists helper_chat_usage_day_idx on helper_chat_usage (day);

-- Verification (run each separately). Expect one row each.
-- select table_name from information_schema.tables where table_name = 'helper_chat_usage';
-- select conname from pg_constraint where conname = 'helper_chat_usage_counts_nonnegative';
