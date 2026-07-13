import { Router } from "express";
import { pool } from "../db/pool.js";

// Public health/readiness endpoint. Checks DB connectivity.
export const healthRouter = Router();

healthRouter.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "degraded", db: "unreachable" });
  }
});
