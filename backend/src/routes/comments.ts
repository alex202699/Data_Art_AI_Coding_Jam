import { Router } from "express";
import { z } from "zod";
import {
  create,
  findById,
  findByTicket,
  remove,
  TicketNotFoundError,
  updateBody,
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
    editedAt: c.edited_at ? c.edited_at.toISOString() : null,
  };
}

function ticketId(req: import("express").Request): string | null {
  const parsed = z.string().uuid().safeParse(req.params.ticketId);
  return parsed.success ? parsed.data : null;
}

function commentId(req: import("express").Request): string | null {
  const parsed = z.string().uuid().safeParse(req.params.commentId);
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

// PATCH /tickets/:ticketId/comments/:commentId — edit own comment (stretch).
// Only the author may edit; does not touch the ticket's modified_at.
commentsRouter.patch(
  "/:commentId",
  asyncHandler(async (req, res) => {
    const cid = commentId(req);
    if (!cid) {
      res.status(400).json({ error: "A valid comment id is required" });
      return;
    }
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Comment cannot be empty" });
      return;
    }
    const existing = await findById(cid);
    if (!existing) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }
    if (existing.author_id !== req.userId) {
      res.status(403).json({ error: "You can only edit your own comments" });
      return;
    }
    const comment = await updateBody(
      cid,
      parsed.data.body,
      req.userId as string,
    );
    if (!comment) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }
    res.json({ comment: toResponse(comment) });
  }),
);

// DELETE /tickets/:ticketId/comments/:commentId — delete own comment (stretch).
commentsRouter.delete(
  "/:commentId",
  asyncHandler(async (req, res) => {
    const cid = commentId(req);
    if (!cid) {
      res.status(400).json({ error: "A valid comment id is required" });
      return;
    }
    const existing = await findById(cid);
    if (!existing) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }
    if (existing.author_id !== req.userId) {
      res.status(403).json({ error: "You can only delete your own comments" });
      return;
    }
    await remove(cid, req.userId as string);
    res.status(204).end();
  }),
);
