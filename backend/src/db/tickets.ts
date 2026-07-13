import type { PoolClient } from "pg";
import { record } from "./activity.js";
import { pool } from "./pool.js";

// Canonical enum values (must mirror the CHECK constraints in 001_init.sql).
export const TICKET_TYPES = ["bug", "feature", "fix"] as const;
export const TICKET_STATES = [
  "new",
  "ready_for_implementation",
  "in_progress",
  "ready_for_acceptance",
  "done",
] as const;
export type TicketType = (typeof TICKET_TYPES)[number];
export type TicketState = (typeof TICKET_STATES)[number];

export interface TicketRow {
  id: string;
  team_id: string;
  epic_id: string | null;
  type: TicketType;
  state: TicketState;
  title: string;
  body: string;
  created_by: string;
  created_at: Date;
  modified_at: Date;
  // Joined, read-only display fields (not columns on tickets).
  epic_title: string | null;
  created_by_email: string;
}

// Creating/editing a ticket whose team no longer exists (team FK 23503).
export class TeamNotFoundError extends Error {
  constructor() {
    super("Team not found");
    this.name = "TeamNotFoundError";
  }
}

// The selected epic does not exist (or was passed a bad id).
export class EpicNotFoundError extends Error {
  constructor() {
    super("Epic not found");
    this.name = "EpicNotFoundError";
  }
}

// The selected epic belongs to a different team than the ticket. The spec
// requires the backend to enforce this; a SQL FK cannot express it directly.
export class EpicTeamMismatchError extends Error {
  constructor() {
    super("Epic belongs to a different team");
    this.name = "EpicTeamMismatchError";
  }
}

// Columns plus joined epic title and creator email, shared by all reads/writes.
const SELECT = `
  t.id, t.team_id, t.epic_id, t.type, t.state, t.title, t.body,
  t.created_by, t.created_at, t.modified_at,
  e.title AS epic_title,
  u.email AS created_by_email`;

const FROM = `
  FROM tickets t
  JOIN users u ON u.id = t.created_by
  LEFT JOIN epics e ON e.id = t.epic_id`;

// All tickets for one team. Ordered by state then most-recently-modified so the
// board can lay out columns directly; filters (type/epic/search) are applied
// client-side per the spec.
export async function findByTeam(teamId: string): Promise<TicketRow[]> {
  const { rows } = await pool.query<TicketRow>(
    `SELECT ${SELECT} ${FROM}
      WHERE t.team_id = $1
      ORDER BY t.state, t.modified_at DESC`,
    [teamId],
  );
  return rows;
}

export async function findById(id: string): Promise<TicketRow | null> {
  const { rows } = await pool.query<TicketRow>(
    `SELECT ${SELECT} ${FROM} WHERE t.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Rejects an epic that is missing or not owned by `teamId`. A null epicId is
// always valid (a ticket need not reference an epic).
async function assertEpicBelongsToTeam(
  epicId: string | null,
  teamId: string,
): Promise<void> {
  if (epicId === null) return;
  const { rows } = await pool.query<{ team_id: string }>(
    `SELECT team_id FROM epics WHERE id = $1`,
    [epicId],
  );
  const epic = rows[0];
  if (!epic) throw new EpicNotFoundError();
  if (epic.team_id !== teamId) throw new EpicTeamMismatchError();
}

export async function create(params: {
  teamId: string;
  epicId: string | null;
  type: TicketType;
  title: string;
  body: string;
  createdBy: string;
}): Promise<TicketRow> {
  await assertEpicBelongsToTeam(params.epicId, params.teamId);
  const client = await pool.connect();
  let id = "";
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO tickets (team_id, epic_id, type, title, body, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        params.teamId,
        params.epicId,
        params.type,
        params.title,
        params.body,
        params.createdBy,
      ],
    );
    id = rows[0].id;
    await record(client, {
      ticketId: id,
      actorId: params.createdBy,
      kind: "created",
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    if (isCode(err, "23503")) throw new TeamNotFoundError();
    throw err;
  } finally {
    client.release();
  }
  // Re-read through the join so the response carries epic title + author.
  return (await findById(id)) as TicketRow;
}

// Full field edit (type, team, epic, title, body, state). The team may change,
// so the epic-team relationship is re-validated. modified_at advances only when
// a value actually changes (adding a comment elsewhere never touches it).
export async function updateFields(
  id: string,
  params: {
    teamId: string;
    epicId: string | null;
    type: TicketType;
    title: string;
    body: string;
    state: TicketState;
  },
  actorId: string,
): Promise<TicketRow | null> {
  await assertEpicBelongsToTeam(params.epicId, params.teamId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Snapshot the old values (locked) so we can record what actually changed.
    const { rows: existing } = await client.query<{
      team_id: string;
      epic_id: string | null;
      type: TicketType;
      title: string;
      body: string;
      state: TicketState;
    }>(
      `SELECT team_id, epic_id, type, title, body, state
         FROM tickets WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (existing.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const before = existing[0];

    await client.query(
      `UPDATE tickets
          SET team_id = $2, epic_id = $3, type = $4, title = $5, body = $6, state = $7,
              modified_at = CASE
                WHEN team_id IS DISTINCT FROM $2
                  OR epic_id IS DISTINCT FROM $3
                  OR type IS DISTINCT FROM $4
                  OR title IS DISTINCT FROM $5
                  OR body IS DISTINCT FROM $6
                  OR state IS DISTINCT FROM $7
                THEN now() ELSE modified_at
              END
        WHERE id = $1`,
      [
        id,
        params.teamId,
        params.epicId,
        params.type,
        params.title,
        params.body,
        params.state,
      ],
    );

    // One activity row per field that actually changed. Team/epic store human
    // labels (resolved now) so history survives later renames/deletes; body
    // stores no values (it can be large — just note that it changed).
    if (before.state !== params.state) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "state_changed",
        field: "state",
        oldValue: before.state,
        newValue: params.state,
      });
    }
    if (before.type !== params.type) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "field_changed",
        field: "type",
        oldValue: before.type,
        newValue: params.type,
      });
    }
    if (before.title !== params.title) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "field_changed",
        field: "title",
        oldValue: before.title,
        newValue: params.title,
      });
    }
    if (before.body !== params.body) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "field_changed",
        field: "body",
      });
    }
    if (before.team_id !== params.teamId) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "field_changed",
        field: "team",
        oldValue: await teamName(client, before.team_id),
        newValue: await teamName(client, params.teamId),
      });
    }
    if (before.epic_id !== params.epicId) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "field_changed",
        field: "epic",
        oldValue: await epicTitle(client, before.epic_id),
        newValue: await epicTitle(client, params.epicId),
      });
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    if (isCode(err, "23503")) throw new TeamNotFoundError();
    throw err;
  } finally {
    client.release();
  }
  return findById(id);
}

// Human labels for activity history, resolved at event time.
async function teamName(client: PoolClient, teamId: string): Promise<string> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT name FROM teams WHERE id = $1`,
    [teamId],
  );
  return rows[0]?.name ?? "(unknown team)";
}

async function epicTitle(
  client: PoolClient,
  epicId: string | null,
): Promise<string> {
  if (epicId === null) return "None";
  const { rows } = await client.query<{ title: string }>(
    `SELECT title FROM epics WHERE id = $1`,
    [epicId],
  );
  return rows[0]?.title ?? "(unknown epic)";
}

// State-only change (drag-and-drop). Lightweight sibling of updateFields; bumps
// modified_at only on a real state change so board ordering stays meaningful.
export async function updateState(
  id: string,
  state: TicketState,
  actorId: string,
): Promise<TicketRow | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: existing } = await client.query<{ state: TicketState }>(
      `SELECT state FROM tickets WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (existing.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const before = existing[0].state;
    await client.query(
      `UPDATE tickets
          SET state = $2,
              modified_at = CASE WHEN state IS DISTINCT FROM $2 THEN now() ELSE modified_at END
        WHERE id = $1`,
      [id, state],
    );
    if (before !== state) {
      await record(client, {
        ticketId: id,
        actorId,
        kind: "state_changed",
        field: "state",
        oldValue: before,
        newValue: state,
      });
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return findById(id);
}

// Deletes a ticket. Its comments cascade (ON DELETE CASCADE), so this never
// hits a referential-integrity conflict. Returns false if it did not exist.
export async function remove(id: string): Promise<boolean> {
  const { rows } = await pool.query<{ id: string }>(
    `DELETE FROM tickets WHERE id = $1 RETURNING id`,
    [id],
  );
  return rows.length > 0;
}

function isCode(err: unknown, code: string): boolean {
  return (
    err !== null &&
    typeof err === "object" &&
    (err as { code?: string }).code === code
  );
}
