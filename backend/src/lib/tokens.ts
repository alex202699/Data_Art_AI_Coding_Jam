import { randomBytes } from "node:crypto";

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface VerificationToken {
  token: string;
  expiresAt: Date;
}

// Generates a single-use email-verification token and its 24h expiry.
// Issuing a new one and overwriting the stored value invalidates any prior
// unused token for that user.
export function newVerificationToken(): VerificationToken {
  return {
    token: randomBytes(32).toString("hex"),
    expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
  };
}
