import { pool } from "./pool.js";

export interface TeamRow {
  id: string;
  name: string;
  created_at: Date;
  modified_at: Date;
  // Reference counts, so the UI can disable deletion while a team is in use.
  epic_count: number;
  ticket_count: number;
}

// Thrown when a team name collides with an existing one (unique index 23505).
export class TeamNameTakenError extends Error {
  constructor() {
    super("Team name already in use");
    this.name = "TeamNameTakenError";
  }
}

// Thrown when deleting a team that still has epics or tickets (FK 23503).
export class TeamReferencedError extends Error {
  constructor() {
    super("Team still has tickets or epics");
    this.name = "TeamReferencedError";
  }
}

// Correlated counts reused across every SELECT/RETURNING so responses are
// shaped identically whether they come from a list, create, or rename.
const COUNTS = `
  (SELECT count(*)::int FROM epics e WHERE e.team_id = teams.id)   AS epic_count,
  (SELECT count(*)::int FROM tickets tk WHERE tk.team_id = teams.id) AS ticket_count`;

export async function findAll(): Promise<TeamRow[]> {
  const { rows } = await pool.query<TeamRow>(
    `SELECT id, name, created_at, modified_at,${COUNTS}
       FROM teams
      ORDER BY lower(name)`,
  );
  return rows;
}

export async function findById(id: string): Promise<TeamRow | null> {
  const { rows } = await pool.query<TeamRow>(
    `SELECT id, name, created_at, modified_at,${COUNTS}
       FROM teams
      WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Creates a team. Throws TeamNameTakenError on a case-insensitive duplicate.
export async function create(name: string): Promise<TeamRow> {
  try {
    const { rows } = await pool.query<TeamRow>(
      `INSERT INTO teams (name)
       VALUES ($1)
       RETURNING id, name, created_at, modified_at,${COUNTS}`,
      [name],
    );
    return rows[0];
  } catch (err) {
    if (isCode(err, "23505")) throw new TeamNameTakenError();
    throw err;
  }
}

// Renames a team in one atomic statement. modified_at advances only on a real
// change; a null return means no such team (-> 404).
export async function rename(
  id: string,
  name: string,
): Promise<TeamRow | null> {
  try {
    const { rows } = await pool.query<TeamRow>(
      `UPDATE teams
          SET name = $2,
              modified_at = CASE WHEN name IS DISTINCT FROM $2 THEN now() ELSE modified_at END
        WHERE id = $1
        RETURNING id, name, created_at, modified_at,${COUNTS}`,
      [id, name],
    );
    return rows[0] ?? null;
  } catch (err) {
    if (isCode(err, "23505")) throw new TeamNameTakenError();
    throw err;
  }
}

// Deletes a team. Throws TeamReferencedError if epics/tickets still reference
// it (ON DELETE RESTRICT -> 23503). Returns false if the team did not exist.
export async function remove(id: string): Promise<boolean> {
  try {
    const { rows } = await pool.query<{ id: string }>(
      `DELETE FROM teams WHERE id = $1 RETURNING id`,
      [id],
    );
    return rows.length > 0;
  } catch (err) {
    if (isCode(err, "23503")) throw new TeamReferencedError();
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
