import { pool } from "./pool.js";

export interface CommentRow {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  created_at: Date;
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
  c.id, c.ticket_id, c.author_id, c.body, c.created_at,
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

// Adds an (immutable) comment. Deliberately does NOT touch the ticket's
// modified_at — a comment must not change board ordering (spec §7).
export async function create(params: {
  ticketId: string;
  authorId: string;
  body: string;
}): Promise<CommentRow> {
  try {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO comments (ticket_id, author_id, body)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [params.ticketId, params.authorId, params.body],
    );
    const { rows: full } = await pool.query<CommentRow>(
      `SELECT ${SELECT} WHERE c.id = $1`,
      [rows[0].id],
    );
    return full[0];
  } catch (err) {
    if (isCode(err, "23503")) throw new TicketNotFoundError();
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
