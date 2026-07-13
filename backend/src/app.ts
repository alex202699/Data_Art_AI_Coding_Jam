import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { requireAuth } from "./middleware/auth.js";
import { authRouter } from "./routes/auth.js";
import { commentsRouter } from "./routes/comments.js";
import { epicsRouter } from "./routes/epics.js";
import { healthRouter } from "./routes/health.js";
import { teamsRouter } from "./routes/teams.js";
import { ticketsRouter } from "./routes/tickets.js";

// Builds the Express app. Exported separately from the server so tests can
// import it without opening a port.
export function createApp() {
  const app = express();

  // Allow the SPA origin to send credentials (the session cookie).
  app.use(
    cors({
      origin: process.env.APP_URL ?? "http://localhost:3000",
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());

  // Public: health + auth (signup, login, verify, resend). /auth/me is
  // individually protected inside the router.
  app.use(healthRouter);
  app.use("/auth", authRouter);

  // Everything below requires authentication.
  app.use("/teams", requireAuth, teamsRouter);
  app.use("/epics", requireAuth, epicsRouter);
  app.use("/tickets", requireAuth, ticketsRouter);
  app.use("/tickets/:ticketId/comments", requireAuth, commentsRouter);

  // Last-resort error handler for anything thrown in a route.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  };
  app.use(errorHandler);

  return app;
}
