import { record } from "./activity.js";
import { pool } from "./pool.js";

export interface CommentRow {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  created_at: Date;
  edited_at: Date | null;
  // Joined for display; not a column on comments.
  author_email: string;
}

// Adding a comment against a ticket that no longer exists (ticket FK 23503).
export class TicketNotFoundError extends Error {
  constructor() {
    super("Ticket not found");
    this.name = "TicketNotFoundError";
  }
}

const SELECT = `
  c.id, c.ticket_id, c.author_id, c.body, c.created_at, c.edited_at,
  u.email AS author_email
  FROM comments c
  JOIN users u ON u.id = c.author_id`;

// Comments for a ticket, oldest first (chronological, per the spec).
export async function findByTicket(ticketId: string): Promise<CommentRow[]> {
  const { rows } = await pool.query<CommentRow>(
    `SELECT ${SELECT} WHERE c.ticket_id = $1 ORDER BY c.created_at ASC`,
    [ticketId],
  );
  return rows;
}

// Single comment by id (used for ownership checks before edit/delete).
export async function findById(id: string): Promise<CommentRow | null> {
  const { rows } = await pool.query<CommentRow>(
    `SELECT ${SELECT} WHERE c.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Adds an (initially immutable) comment and records a 'comment_added' activity
// atomically. Deliberately does NOT touch the ticket's modified_at — a comment
// must not change board ordering (spec §7).
export async function create(params: {
  ticketId: string;
  authorId: string;
  body: string;
}): Promise<CommentRow> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO comments (ticket_id, author_id, body)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [params.ticketId, params.authorId, params.body],
    );
    await record(client, {
      ticketId: params.ticketId,
      actorId: params.authorId,
      kind: "comment_added",
    });
    const { rows: full } = await client.query<CommentRow>(
      `SELECT ${SELECT} WHERE c.id = $1`,
      [rows[0].id],
    );
    await client.query("COMMIT");
    return full[0];
  } catch (err) {
    await client.query("ROLLBACK");
    if (isCode(err, "23503")) throw new TicketNotFoundError();
    throw err;
  } finally {
    client.release();
  }
}

// Edits a comment's body (author-only; caller enforces ownership). Sets
// edited_at and records a 'comment_edited' activity. Never touches the ticket's
// modified_at. Returns null if the comment no longer exists.
export async function updateBody(
  id: string,
  body: string,
  actorId: string,
): Promise<CommentRow | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ ticket_id: string }>(
      `UPDATE comments SET body = $2, edited_at = now() WHERE id = $1 RETURNING ticket_id`,
      [id, body],
    );
    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    await record(client, {
      ticketId: rows[0].ticket_id,
      actorId,
      kind: "comment_edited",
    });
    const { rows: full } = await client.query<CommentRow>(
      `SELECT ${SELECT} WHERE c.id = $1`,
      [id],
    );
    await client.query("COMMIT");
    return full[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Deletes a comment (author-only; caller enforces ownership) and records a
// 'comment_deleted' activity before the row is removed. Returns false if it did
// not exist.
export async function remove(id: string, actorId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ ticket_id: string }>(
      `SELECT ticket_id FROM comments WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await record(client, {
      ticketId: rows[0].ticket_id,
      actorId,
      kind: "comment_deleted",
    });
    await client.query(`DELETE FROM comments WHERE id = $1`, [id]);
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

function isCode(err: unknown, code: string): boolean {
  return (
    err !== null &&
    typeof err === "object" &&
    (err as { code?: string }).code === code
  );
}
