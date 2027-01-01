-- Passkeys. Run in Neon BEFORE deploying this code, ONE statement per run. Safe to run twice.

CREATE TABLE IF NOT EXISTS passkeys (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, credential_id text NOT NULL UNIQUE, public_key text NOT NULL, counter bigint NOT NULL DEFAULT 0, synced boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz);

CREATE INDEX IF NOT EXISTS passkeys_user_id_idx ON passkeys (user_id);

CREATE TABLE IF NOT EXISTS passkey_challenges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), challenge text NOT NULL, user_id uuid REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
