import { pool } from "./pool.js";

export interface EpicRow {
  id: string;
  team_id: string;
  title: string;
  description: string | null;
  created_at: Date;
  modified_at: Date;
  // How many tickets reference this epic (drives disable-delete in the UI).
  ticket_count: number;
}

// Thrown when creating an epic against a team_id that does not exist (FK 23503).
export class TeamNotFoundError extends Error {
  constructor() {
    super("Team not found");
    this.name = "TeamNotFoundError";
  }
}

// Thrown when deleting an epic that tickets still reference (FK 23503).
export class EpicReferencedError extends Error {
  constructor() {
    super("Epic is referenced by tickets");
    this.name = "EpicReferencedError";
  }
}

const TICKET_COUNT = `
  (SELECT count(*)::int FROM tickets tk WHERE tk.epic_id = epics.id) AS ticket_count`;

// Epics for a single team, most-recently-modified first (matches the board's
// ordering convention and the wireframe's "Modified" column).
export async function findByTeam(teamId: string): Promise<EpicRow[]> {
  const { rows } = await pool.query<EpicRow>(
    `SELECT id, team_id, title, description, created_at, modified_at,${TICKET_COUNT}
       FROM epics
      WHERE team_id = $1
      ORDER BY modified_at DESC`,
    [teamId],
  );
  return rows;
}

export async function findById(id: string): Promise<EpicRow | null> {
  const { rows } = await pool.query<EpicRow>(
    `SELECT id, team_id, title, description, created_at, modified_at,${TICKET_COUNT}
       FROM epics
      WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Creates an epic under a team. The team is fixed at creation and can never
// change. Throws TeamNotFoundError if team_id has no matching team.
export async function create(params: {
  teamId: string;
  title: string;
  description: string | null;
}): Promise<EpicRow> {
  try {
    const { rows } = await pool.query<EpicRow>(
      `INSERT INTO epics (team_id, title, description)
       VALUES ($1, $2, $3)
       RETURNING id, team_id, title, description, created_at, modified_at,${TICKET_COUNT}`,
      [params.teamId, params.title, params.description],
    );
    return rows[0];
  } catch (err) {
    if (isCode(err, "23503")) throw new TeamNotFoundError();
    throw err;
  }
}

// Updates title/description only (team is immutable). modified_at advances only
// when a value actually changes. Null return means no such epic (-> 404).
export async function update(
  id: string,
  params: { title: string; description: string | null },
): Promise<EpicRow | null> {
  const { rows } = await pool.query<EpicRow>(
    `UPDATE epics
        SET title = $2,
            description = $3,
            modified_at = CASE
              WHEN title IS DISTINCT FROM $2 OR description IS DISTINCT FROM $3
              THEN now() ELSE modified_at
            END
      WHERE id = $1
      RETURNING id, team_id, title, description, created_at, modified_at,${TICKET_COUNT}`,
    [id, params.title, params.description],
  );
  return rows[0] ?? null;
}

// Deletes an epic. Throws EpicReferencedError if tickets still reference it
// (ON DELETE RESTRICT -> 23503). Returns false if the epic did not exist.
export async function remove(id: string): Promise<boolean> {
  try {
    const { rows } = await pool.query<{ id: string }>(
      `DELETE FROM epics WHERE id = $1 RETURNING id`,
      [id],
    );
    return rows.length > 0;
  } catch (err) {
    if (isCode(err, "23503")) throw new EpicReferencedError();
    throw err;
  }
}

function isCode(err: unknown, code: string): boolean {
  return (
    err !== null &&
    typeof err === "object" &&
    (err as { code?: string }).code === code
  );
}
