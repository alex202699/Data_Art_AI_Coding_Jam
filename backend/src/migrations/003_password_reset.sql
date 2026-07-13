-- Password reset (stretch feature). Single-use reset token with a short expiry,
-- mirroring the email-verification token columns. Issuing a new token
-- invalidates prior unused ones by overwriting these columns.
ALTER TABLE users
    ADD COLUMN reset_token TEXT,
    ADD COLUMN reset_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS users_reset_token_idx ON users (reset_token);
