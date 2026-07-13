import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

// Augment Express Request with the authenticated user id.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// Verifies a bearer token (or `token` cookie) and attaches req.userId.
// Rejects missing/invalid/expired tokens with 401 before any handler runs.
// NOTE: token issuance + the verified-email gate are the backend agent's job;
// this is the scaffold contract that protected routers depend on.
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: "Server auth is not configured" });
    return;
  }

  const header = req.header("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const token = bearer ?? req.cookies?.token;

  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const payload = jwt.verify(token, secret);
    // jwt.verify returns string | JwtPayload; narrow to the object form.
    const sub = typeof payload === "object" ? payload.sub : undefined;
    if (!sub) {
      res.status(401).json({ error: "Invalid token" });
      return;
    }
    req.userId = sub;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
