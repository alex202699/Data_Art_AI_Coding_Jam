"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApiError } from "@/lib/api";
import { resetPassword } from "@/lib/auth";

function ResetInner() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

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
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="auth-card center">
        <div className="badge-check">✓</div>
        <h1>Password updated</h1>
        <p className="subtitle">You can now log in with your new password.</p>
        <p className="link-row">
          <Link href="/login">Continue to login →</Link>
        </p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="auth-card center">
        <h1>Invalid reset link</h1>
        <p className="subtitle">
          This password reset link is missing its token. Request a new one.
        </p>
        <p className="link-row">
          <Link href="/forgot-password">Request a new link →</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <h1>Set a new password</h1>
      <p className="subtitle">Choose a password with at least 8 characters.</p>

      {error && <p className="error">{error}</p>}

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="password">New password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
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
          {submitting ? "Updating…" : "Update password"}
        </button>
      </form>

      <p className="link-row">
        <Link href="/login">Back to log in →</Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="auth-card center">
          <h1>Loading…</h1>
        </div>
      }
    >
      <ResetInner />
    </Suspense>
  );
}
