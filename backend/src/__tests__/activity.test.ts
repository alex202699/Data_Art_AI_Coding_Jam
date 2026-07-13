import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory activity store standing in for the SQL data-access layer. The
// recording of activity on ticket/comment mutations is exercised end-to-end
// against a real database; here we cover the read route + mapping.
interface FakeActivity {
  id: string;
  ticket_id: string;
  actor_id: string;
  kind: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: Date;
  actor_email: string;
}
const store: FakeActivity[] = [];

vi.mock("../db/activity.js", () => ({
  findByTicket: vi.fn(async (ticketId: string) =>
    store
      .filter((a) => a.ticket_id === ticketId)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime()),
  ),
  record: vi.fn(async () => {}),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
const auth = `Bearer ${signSession("test-user")}`;
const TICKET = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  store.length = 0;
  vi.clearAllMocks();
});

describe("ticket activity API", () => {
  it("requires authentication", async () => {
    const res = await request(app).get(`/tickets/${TICKET}/activity`);
    expect(res.status).toBe(401);
  });

  it("400s on an invalid ticket id", async () => {
    const res = await request(app)
      .get(`/tickets/not-a-uuid/activity`)
      .set("Authorization", auth);
    expect(res.status).toBe(400);
  });

  it("returns activity oldest-first mapped to camelCase", async () => {
    store.push(
      {
        id: "a1",
        ticket_id: TICKET,
        actor_id: "u1",
        kind: "created",
        field: null,
        old_value: null,
        new_value: null,
        created_at: new Date(1000),
        actor_email: "alex@example.test",
      },
      {
        id: "a2",
        ticket_id: TICKET,
        actor_id: "u1",
        kind: "state_changed",
        field: "state",
        old_value: "new",
        new_value: "in_progress",
        created_at: new Date(2000),
        actor_email: "alex@example.test",
      },
    );

    const res = await request(app)
      .get(`/tickets/${TICKET}/activity`)
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body.activity).toHaveLength(2);
    expect(res.body.activity[0]).toMatchObject({
      kind: "created",
      actorEmail: "alex@example.test",
    });
    expect(res.body.activity[1]).toMatchObject({
      kind: "state_changed",
      field: "state",
      oldValue: "new",
      newValue: "in_progress",
    });
    expect(res.body.activity[1].createdAt).toMatch(/T.*Z$/);
  });
});
