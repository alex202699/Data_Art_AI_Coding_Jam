import nodemailer from "nodemailer";

// Configurable SMTP transport. Points at Mailpit locally (SMTP_HOST=mailpit,
// SMTP_PORT=1025) and at a real relay (e.g. relay1.dataart.com) in production.
// Auth is only applied when credentials are provided (Mailpit needs none).
function transport() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? 587);
  if (!host) throw new Error("SMTP_HOST is not set");

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  // Port 465 uses implicit TLS; 587 (the submission port a relay like
  // relay1.dataart.com listens on) must upgrade via STARTTLS — require it so we
  // never send credentials or mail over an un-encrypted channel. Mailpit's 1025
  // stays plaintext (no TLS offered locally).
  const secure = port === 465;
  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: port === 587,
    auth: user && pass ? { user, pass } : undefined,
  });
}

// Sends the verification email. The link points at the frontend (APP_URL),
// which renders the verification-result screen and calls the verify API.
export async function sendVerificationEmail(
  email: string,
  token: string,
): Promise<void> {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const from = process.env.SMTP_FROM ?? "no-reply@example.com";
  const verifyUrl = `${appUrl}/verify?token=${encodeURIComponent(token)}`;

  await transport().sendMail({
    from,
    to: email,
    subject: "Verify your email — Ticket Tracker",
    text: `Welcome to Ticket Tracker.\n\nVerify your email within 24 hours:\n${verifyUrl}\n\nIf you did not sign up, you can ignore this message.`,
    html: `<p>Welcome to Ticket Tracker.</p>
<p>Verify your email within 24 hours:</p>
<p><a href="${verifyUrl}">Verify my email</a></p>
<p>If you did not sign up, you can ignore this message.</p>`,
  });
}

// Sends the password-reset email. The link points at the frontend (APP_URL),
// which renders the reset-password screen and calls the reset API.
export async function sendPasswordResetEmail(
  email: string,
  token: string,
): Promise<void> {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const from = process.env.SMTP_FROM ?? "no-reply@example.com";
  const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;

  await transport().sendMail({
    from,
    to: email,
    subject: "Reset your password — Ticket Tracker",
    text: `A password reset was requested for your Ticket Tracker account.\n\nReset your password within 1 hour:\n${resetUrl}\n\nIf you did not request this, you can ignore this message; your password will not change.`,
    html: `<p>A password reset was requested for your Ticket Tracker account.</p>
<p>Reset your password within 1 hour:</p>
<p><a href="${resetUrl}">Reset my password</a></p>
<p>If you did not request this, you can ignore this message; your password will not change.</p>`,
  });
}
