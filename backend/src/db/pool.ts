import { Pool } from "pg";

// Single shared connection pool for the whole app. Never open a client per
// request. Connection details come from DATABASE_URL; SSL is opt-in via
// DATABASE_SSL for managed databases (off for the local compose container).
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

export const pool = new Pool({
  connectionString,
  ssl:
    process.env.DATABASE_SSL === "true"
      ? { rejectUnauthorized: false }
      : undefined,
});
