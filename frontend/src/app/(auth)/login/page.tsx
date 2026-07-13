"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/app/providers";
import { resendVerification } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUnverified(false);
    setResent(false);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setUnverified(true);
        setError("Your account is not verified yet.");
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
    setResent(false);
    try {
      await resendVerification(email);
      setResent(true);
    } catch {
      setResent(true); // response is intentionally generic
    }
  }

  return (
    <div className="auth-card">
      <h1>Log in</h1>
      <p className="subtitle">Use your verified account.</p>

      {error && <p className="error">{error}</p>}
      {resent && (
        <p className="notice">Verification email sent — check your inbox.</p>
      )}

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
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>

      {unverified && (
        <p className="notice">
          Account not verified?{" "}
          <button type="button" className="linklike" onClick={onResend}>
            Resend email
          </button>
        </p>
      )}

      <p className="link-row">
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
      <p className="link-row">
        <Link href="/signup">Create an account →</Link>
      </p>
    </div>
  );
}
