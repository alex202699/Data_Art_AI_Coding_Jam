// Auth API calls. Thin typed wrappers over apiFetch; the session cookie is
// handled by the browser (apiFetch sends credentials).
import { apiFetch } from "./api";

export interface User {
  id: string;
  email: string;
}

export async function signup(email: string, password: string): Promise<void> {
  await apiFetch("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function login(email: string, password: string): Promise<User> {
  const { user } = await apiFetch<{ user: User }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return user;
}

export async function logout(): Promise<void> {
  await apiFetch("/auth/logout", { method: "POST" });
}

export async function verifyEmail(token: string): Promise<void> {
  // Throws ApiError on invalid/expired token (status 400).
  await apiFetch(`/auth/verify?token=${encodeURIComponent(token)}`);
}

export async function resendVerification(email: string): Promise<void> {
  await apiFetch("/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function requestPasswordReset(email: string): Promise<void> {
  await apiFetch("/auth/request-password-reset", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(
  token: string,
  password: string,
): Promise<void> {
  // Throws ApiError on invalid/expired token (status 400).
  await apiFetch("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

export async function getMe(): Promise<User> {
  return apiFetch<User>("/auth/me");
}
