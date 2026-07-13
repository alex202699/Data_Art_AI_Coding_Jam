import argon2 from "argon2";
import { Router } from "express";
import { z } from "zod";
import {
  consumeResetToken,
  createUser,
  EmailTakenError,
  findByEmail,
  findById,
  setResetToken,
  setVerificationToken,
  verifyByToken,
} from "../db/users.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/async-handler.js";
import { cookieOptions, SESSION_COOKIE, signSession } from "../lib/session.js";
import { newResetToken, newVerificationToken } from "../lib/tokens.js";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../services/mailer.js";

export const authRouter = Router();

const credentials = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(200),
});

const hashOptions = { type: argon2.argon2id } as const;

// POST /auth/signup — create an unverified account and email a token.
authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "A valid email and 8+ character password are required",
      });
      return;
    }
    const email = parsed.data.email.trim();
    const passwordHash = await argon2.hash(parsed.data.password, hashOptions);
    const { token, expiresAt } = newVerificationToken();

    try {
      await createUser({
        email,
        passwordHash,
        verificationToken: token,
        verificationExpiresAt: expiresAt,
      });
    } catch (err) {
      if (err instanceof EmailTakenError) {
        res.status(409).json({ error: "Email already registered" });
        return;
      }
      throw err;
    }

    await sendVerificationEmail(email, token);
    res
      .status(201)
      .json({ message: "Account created. Check your email to verify." });
  }),
);

// POST /auth/login — verify credentials, require a verified email, set cookie.
authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const user = await findByEmail(parsed.data.email.trim());
    // Generic 401 for both unknown email and bad password (no enumeration).
    if (
      !user ||
      !(await argon2.verify(user.password_hash, parsed.data.password))
    ) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    if (!user.email_verified) {
      res.status(403).json({
        error: "Please verify your email before logging in",
        code: "email_not_verified",
      });
      return;
    }

    res.cookie(SESSION_COOKIE, signSession(user.id), cookieOptions());
    res.json({ user: { id: user.id, email: user.email } });
  }),
);

// POST /auth/logout — clear the session cookie.
authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
  res.status(204).end();
});

// GET /auth/verify?token=… — consume a single-use verification token.
authRouter.get(
  "/verify",
  asyncHandler(async (req, res) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    if (!token) {
      res.status(400).json({ status: "invalid" });
      return;
    }
    const result = await verifyByToken(token);
    if (!result) {
      res.status(400).json({ status: "invalid" });
      return;
    }
    res.json({ status: "verified" });
  }),
);

// POST /auth/resend-verification — issue a fresh token if unverified.
// Always returns 200 to avoid revealing whether the email exists.
authRouter.post(
  "/resend-verification",
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({ email: z.string().trim().email() })
      .safeParse(req.body);
    if (parsed.success) {
      const { token, expiresAt } = newVerificationToken();
      const updated = await setVerificationToken({
        email: parsed.data.email.trim(),
        verificationToken: token,
        verificationExpiresAt: expiresAt,
      });
      if (updated) {
        await sendVerificationEmail(parsed.data.email.trim(), token);
      }
    }
    res.json({
      message:
        "If that account exists and is unverified, a new email has been sent.",
    });
  }),
);

// POST /auth/request-password-reset — email a single-use reset link.
// Always returns 200 to avoid revealing whether the email exists.
authRouter.post(
  "/request-password-reset",
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({ email: z.string().trim().email() })
      .safeParse(req.body);
    if (parsed.success) {
      const email = parsed.data.email.trim();
      const { token, expiresAt } = newResetToken();
      const updated = await setResetToken({
        email,
        resetToken: token,
        resetExpiresAt: expiresAt,
      });
      if (updated) {
        await sendPasswordResetEmail(email, token);
      }
    }
    res.json({
      message: "If that account exists, a password reset link has been sent.",
    });
  }),
);

// POST /auth/reset-password — consume a single-use reset token and set a new
// password. No auto-login; the user returns to the login screen.
authRouter.post(
  "/reset-password",
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({
        token: z.string().min(1),
        password: z.string().min(8).max(200),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: "A reset token and 8+ character password are required",
        });
      return;
    }
    const passwordHash = await argon2.hash(parsed.data.password, hashOptions);
    const result = await consumeResetToken(parsed.data.token, passwordHash);
    if (!result) {
      res
        .status(400)
        .json({ error: "This reset link is invalid or has expired" });
      return;
    }
    res.json({ message: "Password updated. You can now log in." });
  }),
);

// GET /auth/me — current authenticated user (used to bootstrap the SPA).
authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    // requireAuth guarantees userId, but narrow explicitly instead of asserting.
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const user = await findById(userId);
    if (!user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    res.json({ id: user.id, email: user.email });
  }),
);
