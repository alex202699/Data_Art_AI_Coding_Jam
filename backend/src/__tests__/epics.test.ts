import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory epics store standing in for the SQL data-access layer.
interface FakeEpic {
  id: string;
  team_id: string;
  title: string;
  description: string | null;
  created_at: Date;
  modified_at: Date;
  ticket_count: number;
}
const store = new Map<string, FakeEpic>();
let idSeq = 0;
// team ids that "exist" — an epic create against anything else raises the FK error.
const knownTeams = new Set<string>();

vi.mock("../db/epics.js", () => ({
  TeamNotFoundError: class TeamNotFoundError extends Error {},
  EpicReferencedError: class EpicReferencedError extends Error {},
  findByTeam: vi.fn(async (teamId: string) =>
    [...store.values()]
      .filter((e) => e.team_id === teamId)
      .sort((a, b) => b.modified_at.getTime() - a.modified_at.getTime()),
  ),
  findById: vi.fn(async (id: string) => store.get(id) ?? null),
  create: vi.fn(
    async (p: {
      teamId: string;
      title: string;
      description: string | null;
    }) => {
      if (!knownTeams.has(p.teamId)) {
        const { TeamNotFoundError } = await import("../db/epics.js");
        throw new TeamNotFoundError();
      }
      const id = `epic-${++idSeq}`;
      const now = new Date();
      const row: FakeEpic = {
        id,
        team_id: p.teamId,
        title: p.title,
        description: p.description,
        created_at: now,
        modified_at: now,
        ticket_count: 0,
      };
      store.set(id, row);
      return row;
    },
  ),
  update: vi.fn(
    async (id: string, p: { title: string; description: string | null }) => {
      const epic = store.get(id);
      if (!epic) return null;
      if (epic.title !== p.title || epic.description !== p.description) {
        epic.title = p.title;
        epic.description = p.description;
        epic.modified_at = new Date(epic.modified_at.getTime() + 1000);
      }
      return epic;
    },
  ),
  remove: vi.fn(async (id: string) => {
    const epic = store.get(id);
    if (!epic) return false;
    if (epic.ticket_count > 0) {
      const { EpicReferencedError } = await import("../db/epics.js");
      throw new EpicReferencedError();
    }
    store.delete(id);
    return true;
  }),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
const auth = `Bearer ${signSession("test-user")}`;
const TEAM = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  store.clear();
  knownTeams.clear();
  knownTeams.add(TEAM);
  idSeq = 0;
  vi.clearAllMocks();
});

describe("epics API", () => {
  it("requires authentication", async () => {
    const res = await request(app).get(`/epics?teamId=${TEAM}`);
    expect(res.status).toBe(401);
  });

  it("requires a valid teamId to list", async () => {
    const res = await request(app).get("/epics").set("Authorization", auth);
    expect(res.status).toBe(400);
  });

  it("creates, lists, and edits an epic", async () => {
    const created = await request(app)
      .post("/epics")
      .set("Authorization", auth)
      .send({ teamId: TEAM, title: "Checkout reliability", description: "  " });
    expect(created.status).toBe(201);
    expect(created.body.epic.title).toBe("Checkout reliability");
    // Blank description is normalized to null.
    expect(created.body.epic.description).toBeNull();
    expect(created.body.epic.teamId).toBe(TEAM);
    const id = created.body.epic.id;
    const originalModified = created.body.epic.modifiedAt;

    const list = await request(app)
      .get(`/epics?teamId=${TEAM}`)
      .set("Authorization", auth);
    expect(list.status).toBe(200);
    expect(list.body.epics).toHaveLength(1);

    // A real change advances modifiedAt.
    const edited = await request(app)
      .patch(`/epics/${id}`)
      .set("Authorization", auth)
      .send({ title: "Checkout reliability v2" });
    expect(edited.status).toBe(200);
    expect(edited.body.epic.title).toBe("Checkout reliability v2");
    expect(edited.body.epic.modifiedAt).not.toBe(originalModified);

    // A no-op save does not advance modifiedAt.
    const noop = await request(app)
      .patch(`/epics/${id}`)
      .set("Authorization", auth)
      .send({ title: "Checkout reliability v2" });
    expect(noop.body.epic.modifiedAt).toBe(edited.body.epic.modifiedAt);
  });

  it("rejects creation against a non-existent team (400)", async () => {
    const res = await request(app)
      .post("/epics")
      .set("Authorization", auth)
      .send({
        teamId: "22222222-2222-2222-2222-222222222222",
        title: "Orphan",
      });
    expect(res.status).toBe(400);
  });

  it("returns 409 when deleting an epic that tickets reference", async () => {
    const created = await request(app)
      .post("/epics")
      .set("Authorization", auth)
      .send({ teamId: TEAM, title: "Payments v2" });
    const id = created.body.epic.id;
    store.get(id)!.ticket_count = 1;

    const res = await request(app)
      .delete(`/epics/${id}`)
      .set("Authorization", auth);
    expect(res.status).toBe(409);
    expect(store.size).toBe(1);
  });
});
