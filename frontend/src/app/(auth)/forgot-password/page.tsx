"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPasswordReset } from "@/lib/auth";

// Request a password-reset email. Always shows the same confirmation regardless
// of whether the account exists (anti-enumeration, matching the API).
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
    } catch {
      // Response is intentionally generic; show the same confirmation.
    } finally {
      setSubmitting(false);
      setDone(true);
    }
  }

  if (done) {
    return (
      <div className="auth-card center">
        <div className="badge-check">✓</div>
        <h1>Check your email</h1>
        <p className="subtitle">
          If an account exists for that address, a password reset link is on its
          way. The link expires in 1 hour.
        </p>
        <p className="link-row">
          <Link href="/login">Back to log in →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <h1>Reset password</h1>
      <p className="subtitle">
        Enter your account email and we&apos;ll send a reset link.
      </p>

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            required
          />
        </div>
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? "Sending…" : "Send reset link"}
        </button>
      </form>

      <p className="link-row">
        <Link href="/login">Back to log in →</Link>
      </p>
    </div>
  );
}
