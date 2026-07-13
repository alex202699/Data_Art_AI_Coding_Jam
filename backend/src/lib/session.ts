import type { CookieOptions } from "express";
import jwt from "jsonwebtoken";

// Session token lifetime. Kept in one place so the JWT expiry and the cookie
// maxAge stay in sync.
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not set");
  return s;
}

// Signs a session JWT whose subject is the user id.
export function signSession(userId: string): string {
  return jwt.sign({}, secret(), {
    subject: userId,
    expiresIn: SESSION_TTL_SECONDS,
  });
}

// Cookie options for the httpOnly session cookie. Secure only in production
// (local dev runs over http). SameSite=Lax is enough here because the frontend
// and backend share the `localhost` site.
export function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: "/",
  };
}

export const SESSION_COOKIE = "token";
