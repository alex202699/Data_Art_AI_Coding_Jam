import { pool } from "./pool.js";

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  email_verified: boolean;
}

// Thrown when a signup collides with an existing email (unique index 23505).
export class EmailTakenError extends Error {
  constructor() {
    super("Email already registered");
    this.name = "EmailTakenError";
  }
}

// Look up a user by email, case-insensitively (matches users_email_lower_key).
export async function findByEmail(email: string): Promise<UserRow | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT id, email, password_hash, email_verified
       FROM users
      WHERE lower(email) = lower($1)`,
    [email],
  );
  return rows[0] ?? null;
}

export async function findById(id: string): Promise<UserRow | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT id, email, password_hash, email_verified
       FROM users
      WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Creates an unverified user with a pending verification token.
// Throws EmailTakenError if the (case-insensitive) email already exists.
export async function createUser(params: {
  email: string;
  passwordHash: string;
  verificationToken: string;
  verificationExpiresAt: Date;
}): Promise<string> {
  try {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, verification_token, verification_expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        params.email,
        params.passwordHash,
        params.verificationToken,
        params.verificationExpiresAt,
      ],
    );
    return rows[0].id;
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      (err as { code?: string }).code === "23505"
    ) {
      throw new EmailTakenError();
    }
    throw err;
  }
}

// Replaces a user's verification token/expiry (invalidates prior unused ones).
// Returns the row only if the user exists and is still unverified.
export async function setVerificationToken(params: {
  email: string;
  verificationToken: string;
  verificationExpiresAt: Date;
}): Promise<{ id: string } | null> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE users
        SET verification_token = $2,
            verification_expires_at = $3,
            modified_at = now()
      WHERE lower(email) = lower($1)
        AND email_verified = FALSE
      RETURNING id`,
    [params.email, params.verificationToken, params.verificationExpiresAt],
  );
  return rows[0] ?? null;
}

// Consumes a verification token: marks verified and clears the token in one
// atomic statement. Returns null if the token is unknown, already used, or
// expired.
export async function verifyByToken(
  token: string,
): Promise<{ id: string } | null> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE users
        SET email_verified = TRUE,
            verification_token = NULL,
            verification_expires_at = NULL,
            modified_at = now()
      WHERE verification_token = $1
        AND verification_expires_at > now()
      RETURNING id`,
    [token],
  );
  return rows[0] ?? null;
}

// Stores a fresh password-reset token/expiry (invalidates prior unused ones by
// overwriting the columns). Unlike verification, this applies to any existing
// account regardless of verification state. Returns the row only if the user
// exists (so the caller can decide whether to actually send the email).
export async function setResetToken(params: {
  email: string;
  resetToken: string;
  resetExpiresAt: Date;
}): Promise<{ id: string } | null> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE users
        SET reset_token = $2,
            reset_expires_at = $3,
            modified_at = now()
      WHERE lower(email) = lower($1)
      RETURNING id`,
    [params.email, params.resetToken, params.resetExpiresAt],
  );
  return rows[0] ?? null;
}

// Consumes a reset token: sets the new password hash and clears the token in
// one atomic statement. Returns null if the token is unknown, already used, or
// expired.
export async function consumeResetToken(
  token: string,
  passwordHash: string,
): Promise<{ id: string } | null> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE users
        SET password_hash = $2,
            reset_token = NULL,
            reset_expires_at = NULL,
            modified_at = now()
      WHERE reset_token = $1
        AND reset_expires_at > now()
      RETURNING id`,
    [token, passwordHash],
  );
  return rows[0] ?? null;
}
