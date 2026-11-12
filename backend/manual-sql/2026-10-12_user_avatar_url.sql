-- 2026-10-12: profile photo for Google accounts.
-- Already run by hand in Neon. Run each statement on its own, because the Neon Query editor
-- accepts only one command at a time.

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE users ADD CONSTRAINT users_avatar_url_length CHECK (avatar_url IS NULL OR char_length(avatar_url) BETWEEN 1 AND 2048);
