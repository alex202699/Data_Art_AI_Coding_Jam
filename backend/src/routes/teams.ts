import { Router } from "express";
import { z } from "zod";
import {
  create,
  findById,
  findAll,
  remove,
  rename,
  TeamNameTakenError,
  TeamReferencedError,
  type TeamRow,
} from "../db/teams.js";
import { asyncHandler } from "../lib/async-handler.js";

export const teamsRouter = Router();

const nameSchema = z.object({
  name: z.string().trim().min(1, "Team name is required").max(120),
});

// Shape a DB row into the JSON contract (camelCase + ISO-8601 UTC timestamps).
function toResponse(team: TeamRow) {
  return {
    id: team.id,
    name: team.name,
    ticketCount: team.ticket_count,
    epicCount: team.epic_count,
    createdAt: team.created_at.toISOString(),
    modifiedAt: team.modified_at.toISOString(),
  };
}

// GET /teams — list all teams with reference counts.
teamsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const teams = await findAll();
    res.json({ teams: teams.map(toResponse) });
  }),
);

// POST /teams — create a team.
teamsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = nameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "A non-empty team name is required" });
      return;
    }
    try {
      const team = await create(parsed.data.name);
      res.status(201).json({ team: toResponse(team) });
    } catch (err) {
      if (err instanceof TeamNameTakenError) {
        res.status(409).json({ error: "A team with that name already exists" });
        return;
      }
      throw err;
    }
  }),
);

// PATCH /teams/:id — rename a team.
teamsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const parsed = nameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "A non-empty team name is required" });
      return;
    }
    try {
      const team = await rename(req.params.id, parsed.data.name);
      if (!team) {
        res.status(404).json({ error: "Team not found" });
        return;
      }
      res.json({ team: toResponse(team) });
    } catch (err) {
      if (err instanceof TeamNameTakenError) {
        res.status(409).json({ error: "A team with that name already exists" });
        return;
      }
      throw err;
    }
  }),
);

// DELETE /teams/:id — delete a team, unless it still has epics or tickets.
teamsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    // Distinguish "missing" (404) from "referenced" (409): a delete that raises
    // the FK error means the team exists but is still in use.
    const exists = await findById(req.params.id);
    if (!exists) {
      res.status(404).json({ error: "Team not found" });
      return;
    }
    try {
      await remove(req.params.id);
      res.status(204).end();
    } catch (err) {
      if (err instanceof TeamReferencedError) {
        res.status(409).json({
          error: "This team cannot be deleted while it has tickets or epics",
        });
        return;
      }
      throw err;
    }
  }),
);
