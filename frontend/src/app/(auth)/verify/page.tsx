"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { resendVerification, verifyEmail } from "@/lib/auth";

type Status = "loading" | "verified" | "invalid";

function VerifyInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<Status>("loading");
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    // Guard against React strict-mode double-invoke — the token is single-use.
    if (ran.current) return;
    ran.current = true;

    if (!token) {
      setStatus("invalid");
      return;
    }
    verifyEmail(token)
      .then(() => setStatus("verified"))
      .catch(() => setStatus("invalid"));
  }, [token]);

  if (status === "loading") {
    return (
      <div className="auth-card center">
        <h1>Verifying…</h1>
        <p className="subtitle">Please wait a moment.</p>
      </div>
    );
  }

  if (status === "verified") {
    return (
      <div className="auth-card center">
        <div className="badge-check">✓</div>
        <h1>Email verified</h1>
        <p className="subtitle">Your account is ready to use.</p>
        <button className="btn" type="button" onClick={() => router.push("/login")}>
          Continue to login
        </button>
      </div>
    );
  }

  return (
    <div className="auth-card center">
      <h1>Link expired or invalid</h1>
      <p className="subtitle">
        This verification link is no longer valid. Enter your email to get a new
        one.
      </p>
      {resent && <p className="notice">If that account is unverified, a new email is on its way.</p>}
      <div className="field">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
        />
      </div>
      <button
        className="btn"
        type="button"
        onClick={async () => {
          await resendVerification(email);
          setResent(true);
        }}
      >
        Resend verification email
      </button>
      <p className="link-row">
        <Link href="/login">Back to log in →</Link>
      </p>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="auth-card center">
          <h1>Verifying…</h1>
        </div>
      }
    >
      <VerifyInner />
    </Suspense>
  );
}
