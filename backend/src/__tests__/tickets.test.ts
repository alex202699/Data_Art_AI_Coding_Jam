import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory tickets store standing in for the SQL data-access layer.
interface FakeTicket {
  id: string;
  team_id: string;
  epic_id: string | null;
  type: string;
  state: string;
  title: string;
  body: string;
  created_by: string;
  created_at: Date;
  modified_at: Date;
  epic_title: string | null;
  created_by_email: string;
}
const store = new Map<string, FakeTicket>();
const knownTeams = new Set<string>();
// epicId -> owning teamId, used to exercise the same-team epic rule.
const epics = new Map<string, string>();
let idSeq = 0;

async function assertEpic(epicId: string | null, teamId: string) {
  if (epicId === null) return;
  const { EpicNotFoundError, EpicTeamMismatchError } =
    await import("../db/tickets.js");
  if (!epics.has(epicId)) throw new EpicNotFoundError();
  if (epics.get(epicId) !== teamId) throw new EpicTeamMismatchError();
}

vi.mock("../db/tickets.js", () => ({
  TeamNotFoundError: class TeamNotFoundError extends Error {},
  EpicNotFoundError: class EpicNotFoundError extends Error {},
  EpicTeamMismatchError: class EpicTeamMismatchError extends Error {},
  TICKET_TYPES: ["bug", "feature", "fix"],
  TICKET_STATES: [
    "new",
    "ready_for_implementation",
    "in_progress",
    "ready_for_acceptance",
    "done",
  ],
  findByTeam: vi.fn(async (teamId: string) =>
    [...store.values()].filter((t) => t.team_id === teamId),
  ),
  findById: vi.fn(async (id: string) => store.get(id) ?? null),
  create: vi.fn(
    async (p: {
      teamId: string;
      epicId: string | null;
      type: string;
      title: string;
      body: string;
      createdBy: string;
    }) => {
      if (!knownTeams.has(p.teamId)) {
        const { TeamNotFoundError } = await import("../db/tickets.js");
        throw new TeamNotFoundError();
      }
      await assertEpic(p.epicId, p.teamId);
      const id = `ticket-${++idSeq}`;
      const now = new Date();
      const row: FakeTicket = {
        id,
        team_id: p.teamId,
        epic_id: p.epicId,
        type: p.type,
        state: "new",
        title: p.title,
        body: p.body,
        created_by: p.createdBy,
        created_at: now,
        modified_at: now,
        epic_title: p.epicId ? `Epic ${p.epicId}` : null,
        created_by_email: `${p.createdBy}@example.test`,
      };
      store.set(id, row);
      return row;
    },
  ),
  updateFields: vi.fn(
    async (
      id: string,
      p: {
        teamId: string;
        epicId: string | null;
        type: string;
        title: string;
        body: string;
        state: string;
      },
    ) => {
      const t = store.get(id);
      if (!t) return null;
      await assertEpic(p.epicId, p.teamId);
      const changed =
        t.team_id !== p.teamId ||
        t.epic_id !== p.epicId ||
        t.type !== p.type ||
        t.title !== p.title ||
        t.body !== p.body ||
        t.state !== p.state;
      Object.assign(t, {
        team_id: p.teamId,
        epic_id: p.epicId,
        type: p.type,
        title: p.title,
        body: p.body,
        state: p.state,
      });
      if (changed) t.modified_at = new Date(t.modified_at.getTime() + 1000);
      return t;
    },
  ),
  updateState: vi.fn(async (id: string, state: string) => {
    const t = store.get(id);
    if (!t) return null;
    if (t.state !== state) {
      t.state = state;
      t.modified_at = new Date(t.modified_at.getTime() + 1000);
    }
    return t;
  }),
  remove: vi.fn(async (id: string) => store.delete(id)),
}));

const { createApp } = await import("../app.js");
const { signSession } = await import("../lib/session.js");

const app = createApp();
const auth = `Bearer ${signSession("test-user")}`;
const TEAM = "11111111-1111-1111-1111-111111111111";
const OTHER_TEAM = "22222222-2222-2222-2222-222222222222";
const EPIC = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OTHER_TEAM_EPIC = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

beforeEach(() => {
  store.clear();
  knownTeams.clear();
  knownTeams.add(TEAM);
  knownTeams.add(OTHER_TEAM);
  epics.clear();
  epics.set(EPIC, TEAM);
  epics.set(OTHER_TEAM_EPIC, OTHER_TEAM);
  idSeq = 0;
  vi.clearAllMocks();
});

async function createTicket(overrides: Record<string, unknown> = {}) {
  return request(app)
    .post("/tickets")
    .set("Authorization", auth)
    .send({
      teamId: TEAM,
      type: "bug",
      title: "Login is broken",
      body: "Steps to reproduce…",
      ...overrides,
    });
}

describe("tickets API", () => {
  it("requires authentication", async () => {
    const res = await request(app).get(`/tickets?teamId=${TEAM}`);
    expect(res.status).toBe(401);
  });

  it("requires a valid teamId to list", async () => {
    const res = await request(app).get("/tickets").set("Authorization", auth);
    expect(res.status).toBe(400);
  });

  it("creates a ticket (defaulting to state=new), lists and opens it", async () => {
    const created = await createTicket({ epicId: EPIC });
    expect(created.status).toBe(201);
    expect(created.body.ticket.state).toBe("new");
    expect(created.body.ticket.epicId).toBe(EPIC);
    expect(created.body.ticket.createdByEmail).toContain("@");
    const id = created.body.ticket.id;

    const list = await request(app)
      .get(`/tickets?teamId=${TEAM}`)
      .set("Authorization", auth);
    expect(list.body.tickets).toHaveLength(1);

    const opened = await request(app)
      .get(`/tickets/${id}`)
      .set("Authorization", auth);
    expect(opened.status).toBe(200);
    expect(opened.body.ticket.title).toBe("Login is broken");
  });

  it("validates the type enum on create (400)", async () => {
    const res = await createTicket({ type: "chore" });
    expect(res.status).toBe(400);
  });

  it("rejects an epic from a different team (400)", async () => {
    const res = await createTicket({ epicId: OTHER_TEAM_EPIC });
    expect(res.status).toBe(400);
  });

  it("persists a drag-and-drop state change and advances modifiedAt", async () => {
    const created = await createTicket();
    const id = created.body.ticket.id;
    const before = created.body.ticket.modifiedAt;

    const moved = await request(app)
      .patch(`/tickets/${id}`)
      .set("Authorization", auth)
      .send({ state: "in_progress" });
    expect(moved.status).toBe(200);
    expect(moved.body.ticket.state).toBe("in_progress");
    expect(moved.body.ticket.modifiedAt).not.toBe(before);
  });

  it("edits fields; a no-op save does not advance modifiedAt", async () => {
    const created = await createTicket();
    const id = created.body.ticket.id;

    const edited = await request(app)
      .patch(`/tickets/${id}`)
      .set("Authorization", auth)
      .send({
        teamId: TEAM,
        epicId: null,
        type: "feature",
        title: "Login redesign",
        body: "New body",
        state: "ready_for_implementation",
      });
    expect(edited.status).toBe(200);
    expect(edited.body.ticket.type).toBe("feature");
    const afterEdit = edited.body.ticket.modifiedAt;

    const noop = await request(app)
      .patch(`/tickets/${id}`)
      .set("Authorization", auth)
      .send({
        teamId: TEAM,
        epicId: null,
        type: "feature",
        title: "Login redesign",
        body: "New body",
        state: "ready_for_implementation",
      });
    expect(noop.body.ticket.modifiedAt).toBe(afterEdit);
  });

  it("rejects a full edit that points at a mismatched epic (400)", async () => {
    const created = await createTicket();
    const id = created.body.ticket.id;
    const res = await request(app)
      .patch(`/tickets/${id}`)
      .set("Authorization", auth)
      .send({
        teamId: TEAM,
        epicId: OTHER_TEAM_EPIC,
        type: "bug",
        title: "x",
        body: "y",
        state: "new",
      });
    expect(res.status).toBe(400);
  });

  it("deletes a ticket (204) and 404s afterwards", async () => {
    const created = await createTicket();
    const id = created.body.ticket.id;
    const del = await request(app)
      .delete(`/tickets/${id}`)
      .set("Authorization", auth);
    expect(del.status).toBe(204);
    const opened = await request(app)
      .get(`/tickets/${id}`)
      .set("Authorization", auth);
    expect(opened.status).toBe(404);
  });
});
