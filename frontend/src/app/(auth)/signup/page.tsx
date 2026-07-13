"use client";

import Link from "next/link";
import { useState } from "react";
import { resendVerification, signup } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [resent, setResent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await signup(email, password);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("That email is already registered.");
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function onResend() {
    // Response is intentionally generic; report "sent" either way.
    try {
      await resendVerification(email);
    } finally {
      setResent(true);
    }
  }

  if (done) {
    return (
      <div className="auth-card center">
        <h1>Check your email</h1>
        <p className="subtitle">
          We sent a verification link to <strong>{email}</strong>. Verify within
          24 hours to activate your account.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void onResend()}
        >
          Resend email
        </button>
        {resent && (
          <p className="notice">Verification email sent — check your inbox.</p>
        )}
        <p className="link-row">
          <Link href="/login">Back to log in →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <h1>Create account</h1>
      <p className="subtitle">Email verification is required.</p>

      {error && <p className="error">{error}</p>}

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
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            minLength={8}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input
            id="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Sign up"}
        </button>
      </form>

      <p className="link-row">
        <Link href="/login">Already registered? Log in →</Link>
      </p>
    </div>
  );
}
