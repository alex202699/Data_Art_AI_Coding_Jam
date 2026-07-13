import argon2 from "argon2";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory user store standing in for the SQL data-access layer, so the full
// signup -> verify -> login business flow can run without a database.
interface FakeUser {
  id: string;
  email: string;
  password_hash: string;
  email_verified: boolean;
  verification_token: string | null;
  verification_expires_at: Date | null;
}
const store = new Map<string, FakeUser>();
let idSeq = 0;

vi.mock("../db/users.js", () => ({
  EmailTakenError: class EmailTakenError extends Error {},
  findByEmail: vi.fn(async (email: string) =>
    [...store.values()].find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null,
  ),
  findById: vi.fn(async (id: string) => store.get(id) ?? null),
  createUser: vi.fn(async (p: {
    email: string;
    passwordHash: string;
    verificationToken: string;
    verificationExpiresAt: Date;
  }) => {
    if ([...store.values()].some((u) => u.email.toLowerCase() === p.email.toLowerCase())) {
      const { EmailTakenError } = await import("../db/users.js");
      throw new EmailTakenError();
    }
    const id = `u${++idSeq}`;
    store.set(id, {
      id,
      email: p.email,
      password_hash: p.passwordHash,
      email_verified: false,
      verification_token: p.verificationToken,
      verification_expires_at: p.verificationExpiresAt,
    });
    return id;
  }),
  verifyByToken: vi.fn(async (token: string) => {
    const u = [...store.values()].find(
      (x) =>
        x.verification_token === token &&
        x.verification_expires_at !== null &&
        x.verification_expires_at > new Date(),
    );
    if (!u) return null;
    u.email_verified = true;
    u.verification_token = null;
    return { id: u.id };
  }),
  setVerificationToken: vi.fn(async () => null),
}));

// Don't actually send email.
vi.mock("../services/mailer.js", () => ({
  sendVerificationEmail: vi.fn(async () => {}),
}));

const { createApp } = await import("../app.js");
const { sendVerificationEmail } = await import("../services/mailer.js");

const app = createApp();

beforeEach(() => {
  store.clear();
  idSeq = 0;
  vi.clearAllMocks();
});

describe("auth flow", () => {
  it("rejects a password shorter than 8 characters", async () => {
    const res = await request(app)
      .post("/auth/signup")
      .send({ email: "a@example.com", password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects a duplicate email", async () => {
    await request(app).post("/auth/signup").send({ email: "dup@example.com", password: "password1" });
    const res = await request(app)
      .post("/auth/signup")
      .send({ email: "DUP@example.com", password: "password1" });
    expect(res.status).toBe(409);
  });

  it("signs up (hashing with argon2id), blocks unverified login, then logs in after verification", async () => {
    // Sign up
    const signup = await request(app)
      .post("/auth/signup")
      .send({ email: "flow@example.com", password: "password1" });
    expect(signup.status).toBe(201);
    expect(sendVerificationEmail).toHaveBeenCalledOnce();

    const user = [...store.values()][0];
    expect(user.password_hash.startsWith("$argon2id$")).toBe(true);
    expect(await argon2.verify(user.password_hash, "password1")).toBe(true);
    expect(user.email_verified).toBe(false);

    // Login before verifying -> 403 with the not-verified code
    const blocked = await request(app)
      .post("/auth/login")
      .send({ email: "flow@example.com", password: "password1" });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("email_not_verified");

    // Verify via the emailed token
    const token = user.verification_token!;
    const verify = await request(app).get(`/auth/verify?token=${token}`);
    expect(verify.status).toBe(200);
    expect(verify.body.status).toBe("verified");

    // Re-using the token now fails (single-use)
    const reused = await request(app).get(`/auth/verify?token=${token}`);
    expect(reused.status).toBe(400);

    // Login now succeeds and sets the session cookie
    const login = await request(app)
      .post("/auth/login")
      .send({ email: "flow@example.com", password: "password1" });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe("flow@example.com");
    const cookie = login.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toContain("token=");
    expect(cookie.toLowerCase()).toContain("httponly");
  });

  it("returns a generic 401 for wrong credentials", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: "password1" });
    expect(res.status).toBe(401);
  });
});
