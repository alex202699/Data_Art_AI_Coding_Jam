// Tickets + comments API calls. Thin typed wrappers over apiFetch.
import { apiFetch } from "./api";

export const TICKET_TYPES = ["bug", "feature", "fix"] as const;
export type TicketType = (typeof TICKET_TYPES)[number];

// Canonical states in workflow order — the board renders one column per entry.
export const TICKET_STATES = [
  "new",
  "ready_for_implementation",
  "in_progress",
  "ready_for_acceptance",
  "done",
] as const;
export type TicketState = (typeof TICKET_STATES)[number];

// Human-readable labels for the canonical API values (UI display only).
export const STATE_LABELS: Record<TicketState, string> = {
  new: "New",
  ready_for_implementation: "Ready for Implementation",
  in_progress: "In Progress",
  ready_for_acceptance: "Ready for Acceptance",
  done: "Done",
};

export const TYPE_LABELS: Record<TicketType, string> = {
  bug: "Bug",
  feature: "Feature",
  fix: "Fix",
};

export interface Ticket {
  id: string;
  teamId: string;
  epicId: string | null;
  epicTitle: string | null;
  type: TicketType;
  state: TicketState;
  title: string;
  body: string;
  createdBy: string;
  createdByEmail: string;
  createdAt: string;
  modifiedAt: string;
}

export interface Comment {
  id: string;
  ticketId: string;
  authorId: string;
  authorEmail: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
}

// Recorded ticket events (activity history). `kind` matches the API enum;
// field/oldValue/newValue are populated for field/state changes.
export type ActivityKind =
  | "created"
  | "field_changed"
  | "state_changed"
  | "comment_added"
  | "comment_edited"
  | "comment_deleted";

export interface Activity {
  id: string;
  ticketId: string;
  actorId: string;
  actorEmail: string;
  kind: ActivityKind;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export interface TicketInput {
  teamId: string;
  epicId: string | null;
  type: TicketType;
  title: string;
  body: string;
}

export async function listTickets(teamId: string): Promise<Ticket[]> {
  const { tickets } = await apiFetch<{ tickets: Ticket[] }>(
    `/tickets?teamId=${encodeURIComponent(teamId)}`,
  );
  return tickets;
}

export async function getTicket(id: string): Promise<Ticket> {
  const { ticket } = await apiFetch<{ ticket: Ticket }>(`/tickets/${id}`);
  return ticket;
}

export async function createTicket(input: TicketInput): Promise<Ticket> {
  const { ticket } = await apiFetch<{ ticket: Ticket }>("/tickets", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return ticket;
}

export async function updateTicket(
  id: string,
  input: TicketInput & { state: TicketState },
): Promise<Ticket> {
  const { ticket } = await apiFetch<{ ticket: Ticket }>(`/tickets/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return ticket;
}

// State-only change used by drag-and-drop.
export async function updateTicketState(
  id: string,
  state: TicketState,
): Promise<Ticket> {
  const { ticket } = await apiFetch<{ ticket: Ticket }>(`/tickets/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ state }),
  });
  return ticket;
}

export async function deleteTicket(id: string): Promise<void> {
  await apiFetch(`/tickets/${id}`, { method: "DELETE" });
}

export async function listComments(ticketId: string): Promise<Comment[]> {
  const { comments } = await apiFetch<{ comments: Comment[] }>(
    `/tickets/${ticketId}/comments`,
  );
  return comments;
}

export async function addComment(
  ticketId: string,
  body: string,
): Promise<Comment> {
  const { comment } = await apiFetch<{ comment: Comment }>(
    `/tickets/${ticketId}/comments`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
  return comment;
}

export async function updateComment(
  ticketId: string,
  commentId: string,
  body: string,
): Promise<Comment> {
  const { comment } = await apiFetch<{ comment: Comment }>(
    `/tickets/${ticketId}/comments/${commentId}`,
    { method: "PATCH", body: JSON.stringify({ body }) },
  );
  return comment;
}

export async function deleteComment(
  ticketId: string,
  commentId: string,
): Promise<void> {
  await apiFetch(`/tickets/${ticketId}/comments/${commentId}`, {
    method: "DELETE",
  });
}

export async function listActivity(ticketId: string): Promise<Activity[]> {
  const { activity } = await apiFetch<{ activity: Activity[] }>(
    `/tickets/${ticketId}/activity`,
  );
  return activity;
}
