-- Speeds up verification-token lookups (GET /auth/verify).
CREATE INDEX IF NOT EXISTS users_verification_token_idx
    ON users (verification_token);
