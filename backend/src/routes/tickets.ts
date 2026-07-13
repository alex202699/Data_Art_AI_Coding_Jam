import { Router } from "express";
import { z } from "zod";
import {
  findByTicket as findActivity,
  type ActivityRow,
} from "../db/activity.js";
import {
  create,
  EpicNotFoundError,
  EpicTeamMismatchError,
  findById,
  findByTeam,
  remove,
  TeamNotFoundError,
  TICKET_STATES,
  TICKET_TYPES,
  updateFields,
  updateState,
  type TicketRow,
} from "../db/tickets.js";
import { asyncHandler } from "../lib/async-handler.js";

export const ticketsRouter = Router();

// Optional epic reference: a uuid, or null when the ticket has no epic. A blank
// string from a form select is coerced to null.
const epicIdSchema = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.string().uuid().nullable(),
);

const typeSchema = z.enum(TICKET_TYPES);
const stateSchema = z.enum(TICKET_STATES);
const titleSchema = z.string().trim().min(1, "Title is required").max(200);
const bodySchema = z.string().trim().min(1, "Body is required").max(20000);

const createSchema = z.object({
  teamId: z.string().uuid(),
  epicId: epicIdSchema,
  type: typeSchema,
  title: titleSchema,
  body: bodySchema,
});

// Full field edit (from the edit form) — every editable field is present.
const editSchema = z.object({
  teamId: z.string().uuid(),
  epicId: epicIdSchema,
  type: typeSchema,
  title: titleSchema,
  body: bodySchema,
  state: stateSchema,
});

// State-only edit (from drag-and-drop) — just the target column.
const stateOnlySchema = z.object({ state: stateSchema });

function toResponse(t: TicketRow) {
  return {
    id: t.id,
    teamId: t.team_id,
    epicId: t.epic_id,
    epicTitle: t.epic_title,
    type: t.type,
    state: t.state,
    title: t.title,
    body: t.body,
    createdBy: t.created_by,
    createdByEmail: t.created_by_email,
    createdAt: t.created_at.toISOString(),
    modifiedAt: t.modified_at.toISOString(),
  };
}

function toActivityResponse(a: ActivityRow) {
  return {
    id: a.id,
    ticketId: a.ticket_id,
    actorId: a.actor_id,
    actorEmail: a.actor_email,
    kind: a.kind,
    field: a.field,
    oldValue: a.old_value,
    newValue: a.new_value,
    createdAt: a.created_at.toISOString(),
  };
}

// Maps epic-validation failures to a 400 with a clear message. Returns true if
// it handled the error (response sent), false to let the caller rethrow.
function handleEpicError(err: unknown, res: import("express").Response) {
  if (err instanceof TeamNotFoundError) {
    res.status(400).json({ error: "The selected team no longer exists" });
    return true;
  }
  if (err instanceof EpicNotFoundError) {
    res.status(400).json({ error: "The selected epic no longer exists" });
    return true;
  }
  if (err instanceof EpicTeamMismatchError) {
    res
      .status(400)
      .json({ error: "The selected epic belongs to a different team" });
    return true;
  }
  return false;
}

// GET /tickets?teamId=… — all tickets for one team (board fetch). Filtering by
// type/epic/search is done client-side, so only teamId is required here.
ticketsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const teamId = z.string().uuid().safeParse(req.query.teamId);
    if (!teamId.success) {
      res
        .status(400)
        .json({ error: "A valid teamId query parameter is required" });
      return;
    }
    const tickets = await findByTeam(teamId.data);
    res.json({ tickets: tickets.map(toResponse) });
  }),
);

ticketsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const ticket = await findById(req.params.id);
    if (!ticket) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }
    res.json({ ticket: toResponse(ticket) });
  }),
);

// GET /tickets/:id/activity — chronological (oldest first) activity history.
ticketsRouter.get(
  "/:id/activity",
  asyncHandler(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ error: "A valid ticket id is required" });
      return;
    }
    const activity = await findActivity(id.data);
    res.json({ activity: activity.map(toActivityResponse) });
  }),
);

ticketsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "A valid team, type, title, and body are required",
      });
      return;
    }
    try {
      const ticket = await create({
        ...parsed.data,
        createdBy: req.userId as string,
      });
      res.status(201).json({ ticket: toResponse(ticket) });
    } catch (err) {
      if (handleEpicError(err, res)) return;
      throw err;
    }
  }),
);

// PATCH /tickets/:id — full edit (form) or state-only change (drag-and-drop),
// disambiguated by whether editable fields beyond `state` are present.
ticketsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const isFullEdit =
      req.body != null &&
      ["teamId", "type", "title", "body", "epicId"].some((k) => k in req.body);

    try {
      if (isFullEdit) {
        const parsed = editSchema.safeParse(req.body);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: "All ticket fields must be valid to save" });
          return;
        }
        const ticket = await updateFields(
          req.params.id,
          parsed.data,
          req.userId as string,
        );
        if (!ticket) {
          res.status(404).json({ error: "Ticket not found" });
          return;
        }
        res.json({ ticket: toResponse(ticket) });
        return;
      }

      const parsed = stateOnlySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "A valid state is required" });
        return;
      }
      const ticket = await updateState(
        req.params.id,
        parsed.data.state,
        req.userId as string,
      );
      if (!ticket) {
        res.status(404).json({ error: "Ticket not found" });
        return;
      }
      res.json({ ticket: toResponse(ticket) });
    } catch (err) {
      if (handleEpicError(err, res)) return;
      throw err;
    }
  }),
);

// DELETE /tickets/:id — removes the ticket and cascades its comments.
ticketsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const deleted = await remove(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }
    res.status(204).end();
  }),
);
