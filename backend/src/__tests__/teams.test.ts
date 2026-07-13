import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory teams store standing in for the SQL data-access layer.
interface FakeTeam {
  id: string;
  name: string;
  created_at: Date;
  modified_at: Date;
  epic_count: number;
  ticket_count: number;
}
const store = new Map<string, FakeTeam>();
let idSeq = 0;

vi.mock("../db/teams.js", () => ({
  TeamNameTakenError: class TeamNameTakenError extends Error {},
  TeamReferencedError: class TeamReferencedError extends Error {},
  findAll: vi.fn(async () =>
    [...store.values()].sort((a, b) => a.name.localeCompare(b.name)),
  ),
  findById: vi.fn(async (id: string) => store.get(id) ?? null),
  create: vi.fn(async (name: string) => {
    if (
      [...store.values()].some(
        (t) => t.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      const { TeamNameTakenError } = await import("../db/teams.js");
      throw new TeamNameTakenError();
    }
    const id = `team-${++idSeq}`;
    const now = new Date();
    const row: FakeTeam = {
      id,
      name,
      created_at: now,
      modified_at: now,
      epic_count: 0,
      ticket_count: 0,
    };
    store.set(id, row);
    return row;
  }),
  rename: vi.fn(async (id: string, name: string) => {
    const team = store.get(id);
    if (!team) return null;
    if (
      [...store.values()].some(
        (t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      const { TeamNameTakenError } = await import("../db/teams.js");
      throw new TeamNameTakenError();
    }
    if (team.name !== name) {
      team.name = name;
      team.modified_at = new Date();
    }
    return team;
  }),
  remove: vi.fn(async (id: string) => {
    const team = store.get(id);
    if (!team) return false;
    if (team.epic_count > 0 || team.ticket_count > 0) {
      const { TeamReferencedError } = await import("../db/teams.js");
      throw new TeamReferencedError();
    }
    store.delete(id);
    return true;
  }),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
const auth = `Bearer ${signSession("test-user")}`;

beforeEach(() => {
  store.clear();
  idSeq = 0;
  vi.clearAllMocks();
});

describe("teams API", () => {
  it("requires authentication", async () => {
    const res = await request(app).get("/teams");
    expect(res.status).toBe(401);
  });

  it("creates, lists, renames, and deletes a team", async () => {
    const created = await request(app)
      .post("/teams")
      .set("Authorization", auth)
      .send({ name: "Payments Team" });
    expect(created.status).toBe(201);
    expect(created.body.team.name).toBe("Payments Team");
    expect(created.body.team.ticketCount).toBe(0);
    expect(created.body.team.epicCount).toBe(0);
    expect(typeof created.body.team.createdAt).toBe("string");
    const id = created.body.team.id;

    const list = await request(app).get("/teams").set("Authorization", auth);
    expect(list.status).toBe(200);
    expect(list.body.teams).toHaveLength(1);

    const renamed = await request(app)
      .patch(`/teams/${id}`)
      .set("Authorization", auth)
      .send({ name: "Payments" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.team.name).toBe("Payments");

    const deleted = await request(app)
      .delete(`/teams/${id}`)
      .set("Authorization", auth);
    expect(deleted.status).toBe(204);
    expect(store.size).toBe(0);
  });

  it("rejects a blank name (400) and a duplicate name (409)", async () => {
    const blank = await request(app)
      .post("/teams")
      .set("Authorization", auth)
      .send({ name: "   " });
    expect(blank.status).toBe(400);

    await request(app)
      .post("/teams")
      .set("Authorization", auth)
      .send({ name: "Mobile" });
    const dup = await request(app)
      .post("/teams")
      .set("Authorization", auth)
      .send({ name: "mobile" });
    expect(dup.status).toBe(409);
  });

  it("returns 409 when deleting a team that still has epics or tickets", async () => {
    const created = await request(app)
      .post("/teams")
      .set("Authorization", auth)
      .send({ name: "Internal Tools" });
    const id = created.body.team.id;
    // Simulate the team being referenced by an epic.
    store.get(id)!.epic_count = 1;

    const res = await request(app)
      .delete(`/teams/${id}`)
      .set("Authorization", auth);
    expect(res.status).toBe(409);
    expect(store.size).toBe(1);
  });
});
