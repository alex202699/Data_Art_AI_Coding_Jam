import { randomBytes } from "node:crypto";

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour (shorter — password resets are time-sensitive)

export interface TokenWithExpiry {
  token: string;
  expiresAt: Date;
}

// Generates a single-use email-verification token and its 24h expiry.
// Issuing a new one and overwriting the stored value invalidates any prior
// unused token for that user.
export function newVerificationToken(): TokenWithExpiry {
  return {
    token: randomBytes(32).toString("hex"),
    expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
  };
}

// Generates a single-use password-reset token and its 1h expiry. Same
// invalidate-on-reissue semantics as the verification token.
export function newResetToken(): TokenWithExpiry {
  return {
    token: randomBytes(32).toString("hex"),
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  };
}
