import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory comments store standing in for the SQL data-access layer.
interface FakeComment {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  created_at: Date;
  author_email: string;
}
const store: FakeComment[] = [];
const knownTickets = new Set<string>();
let idSeq = 0;
let clock = 0;

vi.mock("../db/comments.js", () => ({
  TicketNotFoundError: class TicketNotFoundError extends Error {},
  findByTicket: vi.fn(async (ticketId: string) =>
    store
      .filter((c) => c.ticket_id === ticketId)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime()),
  ),
  create: vi.fn(
    async (p: { ticketId: string; authorId: string; body: string }) => {
      if (!knownTickets.has(p.ticketId)) {
        const { TicketNotFoundError } = await import("../db/comments.js");
        throw new TicketNotFoundError();
      }
      const row: FakeComment = {
        id: `comment-${++idSeq}`,
        ticket_id: p.ticketId,
        author_id: p.authorId,
        body: p.body,
        created_at: new Date(++clock * 1000),
        author_email: `${p.authorId}@example.test`,
      };
      store.push(row);
      return row;
    },
  ),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
const auth = `Bearer ${signSession("test-user")}`;
const TICKET = "11111111-1111-1111-1111-111111111111";
const MISSING = "99999999-9999-9999-9999-999999999999";

beforeEach(() => {
  store.length = 0;
  knownTickets.clear();
  knownTickets.add(TICKET);
  idSeq = 0;
  clock = 0;
  vi.clearAllMocks();
});

describe("comments API", () => {
  it("requires authentication", async () => {
    const res = await request(app).get(`/tickets/${TICKET}/comments`);
    expect(res.status).toBe(401);
  });

  it("adds comments and returns them oldest-first with author + timestamp", async () => {
    const first = await request(app)
      .post(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth)
      .send({ body: "First" });
    expect(first.status).toBe(201);
    expect(first.body.comment.authorEmail).toContain("@");
    expect(first.body.comment.createdAt).toMatch(/T.*Z$/);

    await request(app)
      .post(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth)
      .send({ body: "Second" });

    const list = await request(app)
      .get(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth);
    expect(list.status).toBe(200);
    expect(list.body.comments.map((c: { body: string }) => c.body)).toEqual([
      "First",
      "Second",
    ]);
  });

  it("rejects an empty comment body (400)", async () => {
    const res = await request(app)
      .post(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth)
      .send({ body: "   " });
    expect(res.status).toBe(400);
  });

  it("404s when commenting on a non-existent ticket", async () => {
    const res = await request(app)
      .post(`/tickets/${MISSING}/comments`)
      .set("Authorization", auth)
      .send({ body: "Hello" });
    expect(res.status).toBe(404);
  });
});
