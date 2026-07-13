import type { PoolClient } from "pg";
import { pool } from "./pool.js";

// Recorded ticket events. Mirrors the CHECK constraint in 005_ticket_activity.sql.
export const ACTIVITY_KINDS = [
  "created",
  "field_changed",
  "state_changed",
  "comment_added",
  "comment_edited",
  "comment_deleted",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export interface ActivityRow {
  id: string;
  ticket_id: string;
  actor_id: string;
  kind: ActivityKind;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: Date;
  // Joined for display; not a column on ticket_activity.
  actor_email: string;
}

const SELECT = `
  a.id, a.ticket_id, a.actor_id, a.kind, a.field, a.old_value, a.new_value, a.created_at,
  u.email AS actor_email
  FROM ticket_activity a
  JOIN users u ON u.id = a.actor_id`;

// Activity for a ticket, oldest first. clock_timestamp() (set on insert) gives
// each event a distinct time even within a single transaction, so multiple
// changes from one save stay in the order they were recorded.
export async function findByTicket(ticketId: string): Promise<ActivityRow[]> {
  const { rows } = await pool.query<ActivityRow>(
    `SELECT ${SELECT} WHERE a.ticket_id = $1 ORDER BY a.created_at ASC`,
    [ticketId],
  );
  return rows;
}

// Appends one activity row using the CALLER's transaction client, so the event
// commits atomically with the ticket/comment change that produced it.
export async function record(
  client: PoolClient,
  entry: {
    ticketId: string;
    actorId: string;
    kind: ActivityKind;
    field?: string | null;
    oldValue?: string | null;
    newValue?: string | null;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO ticket_activity
       (ticket_id, actor_id, kind, field, old_value, new_value, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp())`,
    [
      entry.ticketId,
      entry.actorId,
      entry.kind,
      entry.field ?? null,
      entry.oldValue ?? null,
      entry.newValue ?? null,
    ],
  );
}
