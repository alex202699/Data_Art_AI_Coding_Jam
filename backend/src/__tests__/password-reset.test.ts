import argon2 from "argon2";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory user store standing in for the SQL data-access layer, so the full
// signup -> verify -> reset -> login flow runs without a database.
interface FakeUser {
  id: string;
  email: string;
  password_hash: string;
  email_verified: boolean;
  verification_token: string | null;
  verification_expires_at: Date | null;
  reset_token: string | null;
  reset_expires_at: Date | null;
}
const store = new Map<string, FakeUser>();
let idSeq = 0;

const byEmail = (email: string) =>
  [...store.values()].find(
    (u) => u.email.toLowerCase() === email.toLowerCase(),
  ) ?? null;

vi.mock("../db/users.js", () => ({
  EmailTakenError: class EmailTakenError extends Error {},
  findByEmail: vi.fn(async (email: string) => byEmail(email)),
  findById: vi.fn(async (id: string) => store.get(id) ?? null),
  createUser: vi.fn(
    async (p: {
      email: string;
      passwordHash: string;
      verificationToken: string;
      verificationExpiresAt: Date;
    }) => {
      const id = `u${++idSeq}`;
      store.set(id, {
        id,
        email: p.email,
        password_hash: p.passwordHash,
        email_verified: false,
        verification_token: p.verificationToken,
        verification_expires_at: p.verificationExpiresAt,
        reset_token: null,
        reset_expires_at: null,
      });
      return id;
    },
  ),
  verifyByToken: vi.fn(async (token: string) => {
    const u = [...store.values()].find((x) => x.verification_token === token);
    if (!u) return null;
    u.email_verified = true;
    u.verification_token = null;
    return { id: u.id };
  }),
  setVerificationToken: vi.fn(async () => null),
  setResetToken: vi.fn(
    async (p: { email: string; resetToken: string; resetExpiresAt: Date }) => {
      const u = byEmail(p.email);
      if (!u) return null;
      u.reset_token = p.resetToken;
      u.reset_expires_at = p.resetExpiresAt;
      return { id: u.id };
    },
  ),
  consumeResetToken: vi.fn(async (token: string, passwordHash: string) => {
    const u = [...store.values()].find(
      (x) =>
        x.reset_token === token &&
        x.reset_expires_at !== null &&
        x.reset_expires_at > new Date(),
    );
    if (!u) return null;
    u.password_hash = passwordHash;
    u.reset_token = null;
    u.reset_expires_at = null;
    return { id: u.id };
  }),
}));

vi.mock("../services/mailer.js", () => ({
  sendVerificationEmail: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
}));

const { createApp } = await import("../app.js");
const { sendPasswordResetEmail } = await import("../services/mailer.js");

const app = createApp();

async function signupVerified(email: string, password: string) {
  await request(app).post("/auth/signup").send({ email, password });
  const user = byEmail(email)!;
  await request(app).get(`/auth/verify?token=${user.verification_token}`);
  return user;
}

beforeEach(() => {
  store.clear();
  idSeq = 0;
  vi.clearAllMocks();
});

describe("password reset flow", () => {
  it("always returns 200 for a reset request (no account enumeration)", async () => {
    const unknown = await request(app)
      .post("/auth/request-password-reset")
      .send({ email: "nobody@example.com" });
    expect(unknown.status).toBe(200);
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("emails a token, resets the password, and lets the user log in with it", async () => {
    await signupVerified("reset@example.com", "oldpassword1");

    const req = await request(app)
      .post("/auth/request-password-reset")
      .send({ email: "reset@example.com" });
    expect(req.status).toBe(200);
    expect(sendPasswordResetEmail).toHaveBeenCalledOnce();

    const token = byEmail("reset@example.com")!.reset_token!;
    expect(token).toBeTruthy();

    const reset = await request(app)
      .post("/auth/reset-password")
      .send({ token, password: "newpassword2" });
    expect(reset.status).toBe(200);

    // Stored hash is argon2id of the NEW password.
    const user = byEmail("reset@example.com")!;
    expect(user.password_hash.startsWith("$argon2id$")).toBe(true);
    expect(await argon2.verify(user.password_hash, "newpassword2")).toBe(true);

    // Old password no longer works; new password logs in.
    const old = await request(app)
      .post("/auth/login")
      .send({ email: "reset@example.com", password: "oldpassword1" });
    expect(old.status).toBe(401);

    const login = await request(app)
      .post("/auth/login")
      .send({ email: "reset@example.com", password: "newpassword2" });
    expect(login.status).toBe(200);
  });

  it("rejects a reused (already consumed) reset token", async () => {
    await signupVerified("reuse@example.com", "oldpassword1");
    await request(app)
      .post("/auth/request-password-reset")
      .send({ email: "reuse@example.com" });
    const token = byEmail("reuse@example.com")!.reset_token!;

    const first = await request(app)
      .post("/auth/reset-password")
      .send({ token, password: "newpassword2" });
    expect(first.status).toBe(200);

    const second = await request(app)
      .post("/auth/reset-password")
      .send({ token, password: "another3pass" });
    expect(second.status).toBe(400);
  });

  it("rejects a reset with a too-short password", async () => {
    const res = await request(app)
      .post("/auth/reset-password")
      .send({ token: "whatever", password: "short" });
    expect(res.status).toBe(400);
  });
});
