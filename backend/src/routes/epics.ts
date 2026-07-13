import { Router } from "express";
import { z } from "zod";
import {
  create,
  EpicReferencedError,
  findById,
  findByTeam,
  remove,
  TeamNotFoundError,
  update,
  type EpicRow,
} from "../db/epics.js";
import { asyncHandler } from "../lib/async-handler.js";

export const epicsRouter = Router();

// Normalize an optional description: trim, and treat blank as absent (null).
const descriptionSchema = z
  .string()
  .max(2000)
  .optional()
  .transform((d) => {
    const trimmed = d?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
  });

const createSchema = z.object({
  teamId: z.string().uuid(),
  title: z.string().trim().min(1, "Epic title is required").max(200),
  description: descriptionSchema,
});

const updateSchema = z.object({
  title: z.string().trim().min(1, "Epic title is required").max(200),
  description: descriptionSchema,
});

// Shape a DB row into the JSON contract (camelCase + ISO-8601 UTC timestamps).
function toResponse(epic: EpicRow) {
  return {
    id: epic.id,
    teamId: epic.team_id,
    title: epic.title,
    description: epic.description,
    ticketCount: epic.ticket_count,
    createdAt: epic.created_at.toISOString(),
    modifiedAt: epic.modified_at.toISOString(),
  };
}

// GET /epics?teamId=… — list a single team's epics. teamId is required, since
// epics are always viewed and created in the context of a selected team.
epicsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const teamId = z.string().uuid().safeParse(req.query.teamId);
    if (!teamId.success) {
      res
        .status(400)
        .json({ error: "A valid teamId query parameter is required" });
      return;
    }
    const epics = await findByTeam(teamId.data);
    res.json({ epics: epics.map(toResponse) });
  }),
);

// POST /epics — create an epic under a team (team fixed at creation).
epicsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "A valid teamId and non-empty title are required" });
      return;
    }
    try {
      const epic = await create({
        teamId: parsed.data.teamId,
        title: parsed.data.title,
        description: parsed.data.description,
      });
      res.status(201).json({ epic: toResponse(epic) });
    } catch (err) {
      if (err instanceof TeamNotFoundError) {
        res.status(400).json({ error: "The selected team no longer exists" });
        return;
      }
      throw err;
    }
  }),
);

// PATCH /epics/:id — edit title/description (team cannot be changed).
epicsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "A non-empty title is required" });
      return;
    }
    const epic = await update(req.params.id, {
      title: parsed.data.title,
      description: parsed.data.description,
    });
    if (!epic) {
      res.status(404).json({ error: "Epic not found" });
      return;
    }
    res.json({ epic: toResponse(epic) });
  }),
);

// DELETE /epics/:id — delete an epic, unless tickets still reference it.
epicsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const exists = await findById(req.params.id);
    if (!exists) {
      res.status(404).json({ error: "Epic not found" });
      return;
    }
    try {
      await remove(req.params.id);
      res.status(204).end();
    } catch (err) {
      if (err instanceof EpicReferencedError) {
        res.status(409).json({
          error: "This epic cannot be deleted while tickets reference it",
        });
        return;
      }
      throw err;
    }
  }),
);
