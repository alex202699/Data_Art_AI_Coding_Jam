import { Router } from "express";
import { z } from "zod";
import {
  create,
  findByTicket,
  TicketNotFoundError,
  type CommentRow,
} from "../db/comments.js";
import { asyncHandler } from "../lib/async-handler.js";

// mergeParams so the parent mount's :ticketId is visible here
// (app.ts: /tickets/:ticketId/comments).
export const commentsRouter = Router({ mergeParams: true });

const bodySchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(20000),
});

function toResponse(c: CommentRow) {
  return {
    id: c.id,
    ticketId: c.ticket_id,
    authorId: c.author_id,
    authorEmail: c.author_email,
    body: c.body,
    createdAt: c.created_at.toISOString(),
  };
}

function ticketId(req: import("express").Request): string | null {
  const parsed = z.string().uuid().safeParse(req.params.ticketId);
  return parsed.success ? parsed.data : null;
}

// GET /tickets/:ticketId/comments — chronological (oldest first).
commentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const id = ticketId(req);
    if (!id) {
      res.status(400).json({ error: "A valid ticket id is required" });
      return;
    }
    const comments = await findByTicket(id);
    res.json({ comments: comments.map(toResponse) });
  }),
);

// POST /tickets/:ticketId/comments — add an (immutable) comment. Does not touch
// the ticket's modified_at, so board ordering is unaffected.
commentsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const id = ticketId(req);
    if (!id) {
      res.status(400).json({ error: "A valid ticket id is required" });
      return;
    }
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Comment cannot be empty" });
      return;
    }
    try {
      const comment = await create({
        ticketId: id,
        authorId: req.userId as string,
        body: parsed.data.body,
      });
      res.status(201).json({ comment: toResponse(comment) });
    } catch (err) {
      if (err instanceof TicketNotFoundError) {
        res.status(404).json({ error: "Ticket not found" });
        return;
      }
      throw err;
    }
  }),
);
