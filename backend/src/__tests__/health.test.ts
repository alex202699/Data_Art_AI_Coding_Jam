import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Mock the DB pool so the test runs without a live database.
vi.mock("../db/pool.js", () => ({
  pool: { query: vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] }) },
}));

const { createApp } = await import("../app.js");

describe("GET /health", () => {
  it("returns ok when the database is reachable", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("rejects protected routes without a token", async () => {
    const res = await request(createApp()).get("/teams");
    expect(res.status).toBe(401);
  });
});
