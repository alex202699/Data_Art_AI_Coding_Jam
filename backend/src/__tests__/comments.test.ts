import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory comments store standing in for the SQL data-access layer.
interface FakeComment {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  created_at: Date;
  edited_at: Date | null;
  author_email: string;
}
const store: FakeComment[] = [];
const knownTickets = new Set<string>();
let idSeq = 0;
let clock = 0;

const find = (id: string) => store.find((c) => c.id === id) ?? null;

vi.mock("../db/comments.js", () => ({
  TicketNotFoundError: class TicketNotFoundError extends Error {},
  findByTicket: vi.fn(async (ticketId: string) =>
    store
      .filter((c) => c.ticket_id === ticketId)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime()),
  ),
  findById: vi.fn(async (id: string) => find(id)),
  create: vi.fn(
    async (p: { ticketId: string; authorId: string; body: string }) => {
      if (!knownTickets.has(p.ticketId)) {
        const { TicketNotFoundError } = await import("../db/comments.js");
        throw new TicketNotFoundError();
      }
      idSeq++;
      const row: FakeComment = {
        id: randomUUID(),
        ticket_id: p.ticketId,
        author_id: p.authorId,
        body: p.body,
        created_at: new Date(++clock * 1000),
        edited_at: null,
        author_email: `${p.authorId}@example.test`,
      };
      store.push(row);
      return row;
    },
  ),
  updateBody: vi.fn(async (id: string, body: string) => {
    const row = find(id);
    if (!row) return null;
    row.body = body;
    row.edited_at = new Date(++clock * 1000);
    return row;
  }),
  remove: vi.fn(async (id: string) => {
    const i = store.findIndex((c) => c.id === id);
    if (i === -1) return false;
    store.splice(i, 1);
    return true;
  }),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
// The authenticated user is "test-user" (subject of the signed session).
const auth = `Bearer ${signSession("test-user")}`;
const TICKET = "11111111-1111-1111-1111-111111111111";
const MISSING = "99999999-9999-9999-9999-999999999999";
const CID = "22222222-2222-2222-2222-222222222222";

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
    expect(first.body.comment.editedAt).toBeNull();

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

  it("lets the author edit their own comment (sets editedAt)", async () => {
    const created = await request(app)
      .post(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth)
      .send({ body: "Original" });
    const id = created.body.comment.id;

    const edit = await request(app)
      .patch(`/tickets/${TICKET}/comments/${id}`)
      .set("Authorization", auth)
      .send({ body: "Edited" });
    expect(edit.status).toBe(200);
    expect(edit.body.comment.body).toBe("Edited");
    expect(edit.body.comment.editedAt).toMatch(/T.*Z$/);
  });

  it("forbids editing or deleting another user's comment (403)", async () => {
    // A comment owned by someone else.
    store.push({
      id: CID,
      ticket_id: TICKET,
      author_id: "other-user",
      body: "Not yours",
      created_at: new Date(1000),
      edited_at: null,
      author_email: "other@example.test",
    });

    const edit = await request(app)
      .patch(`/tickets/${TICKET}/comments/${CID}`)
      .set("Authorization", auth)
      .send({ body: "Hijacked" });
    expect(edit.status).toBe(403);

    const del = await request(app)
      .delete(`/tickets/${TICKET}/comments/${CID}`)
      .set("Authorization", auth);
    expect(del.status).toBe(403);

    // The comment is untouched.
    expect(find(CID)?.body).toBe("Not yours");
  });

  it("lets the author delete their own comment (204)", async () => {
    const created = await request(app)
      .post(`/tickets/${TICKET}/comments`)
      .set("Authorization", auth)
      .send({ body: "Delete me" });
    const id = created.body.comment.id;

    const del = await request(app)
      .delete(`/tickets/${TICKET}/comments/${id}`)
      .set("Authorization", auth);
    expect(del.status).toBe(204);
    expect(find(id)).toBeNull();
  });

  it("404s editing a comment that does not exist", async () => {
    const res = await request(app)
      .patch(`/tickets/${TICKET}/comments/${CID}`)
      .set("Authorization", auth)
      .send({ body: "Nope" });
    expect(res.status).toBe(404);
  });
});
