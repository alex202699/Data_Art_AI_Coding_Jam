"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/app/providers";
import { ApiError } from "@/lib/api";
import { listEpics, type Epic } from "@/lib/epics";
import { formatCommentTime, formatDateTimeUTC } from "@/lib/format";
import { listTeams, type Team } from "@/lib/teams";
import {
  addComment,
  createTicket,
  deleteComment,
  deleteTicket,
  getTicket,
  listActivity,
  listComments,
  STATE_LABELS,
  TICKET_STATES,
  TICKET_TYPES,
  TYPE_LABELS,
  updateComment,
  updateTicket,
  type Activity,
  type Comment,
  type Ticket,
  type TicketState,
  type TicketType,
} from "@/lib/tickets";
import { useAppSelector } from "@/store/hooks";

// Human-readable summary of an activity entry for the history feed.
function describeActivity(a: Activity): string {
  const stateLabel = (v: string | null) =>
    (v && STATE_LABELS[v as TicketState]) || v || "—";
  const typeLabel = (v: string | null) =>
    (v && TYPE_LABELS[v as TicketType]) || v || "—";
  switch (a.kind) {
    case "created":
      return "created the ticket";
    case "comment_added":
      return "added a comment";
    case "comment_edited":
      return "edited a comment";
    case "comment_deleted":
      return "deleted a comment";
    case "state_changed":
      return `changed state from ${stateLabel(a.oldValue)} to ${stateLabel(a.newValue)}`;
    case "field_changed":
      switch (a.field) {
        case "body":
          return "updated the description";
        case "title":
          return `changed the title to “${a.newValue}”`;
        case "type":
          return `changed type from ${typeLabel(a.oldValue)} to ${typeLabel(a.newValue)}`;
        case "team":
          return `moved from team ${a.oldValue} to ${a.newValue}`;
        case "epic":
          return `changed epic from ${a.oldValue} to ${a.newValue}`;
        default:
          return `changed ${a.field}`;
      }
    default:
      return a.kind;
  }
}

interface TicketEditorProps {
  // "create" starts a blank ticket in the board's team; "edit" loads an
  // existing ticket by id for viewing/editing.
  mode: "create" | "edit";
  ticketId?: string;
}

// Ticket details / create / edit screen (Wireframe 3). Rendered as a routed
// page under the board (/tickets/new, /tickets/:id), not a modal, so it has its
// own URL and a "← Back to <team>" link.
export function TicketEditor({ mode, ticketId }: TicketEditorProps) {
  const router = useRouter();
  const { user } = useAuth();
  const selectedTeamId = useAppSelector((s) => s.ui.selectedTeamId);

  const [teams, setTeams] = useState<Team[]>([]);

  // Form fields.
  const [teamId, setTeamId] = useState(selectedTeamId ?? "");
  const [epicId, setEpicId] = useState<string | null>(null);
  const [type, setType] = useState<TicketType>("bug");
  const [state, setState] = useState<TicketState>("new");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  // Epics for the currently-selected team (drives the epic dropdown).
  const [epics, setEpics] = useState<Epic[]>([]);

  // Loaded ticket metadata (created by / timestamps), edit mode only.
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Comments.
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentError, setCommentError] = useState("");
  const [posting, setPosting] = useState(false);

  // Inline comment editing (own comments only).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");

  // Activity history.
  const [activity, setActivity] = useState<Activity[]>([]);

  // Load the team list (for the selector and the back-link name).
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await listTeams();
        if (!active) return;
        setTeams(list);
        // Default a new ticket's team when nothing is selected yet.
        if (mode === "create" && !teamId && list.length > 0) {
          setTeamId((cur) => cur || list[0].id);
        }
      } catch {
        // The selector simply stays empty; save still validates server-side.
      }
    })();
    return () => {
      active = false;
    };
    // teamId intentionally omitted: this only seeds an initial default.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Load the existing ticket + its comments (edit mode).
  useEffect(() => {
    if (mode !== "edit" || !ticketId) return;
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        const [t, c, a] = await Promise.all([
          getTicket(ticketId),
          listComments(ticketId),
          listActivity(ticketId),
        ]);
        if (!active) return;
        setTicket(t);
        setTeamId(t.teamId);
        setEpicId(t.epicId);
        setType(t.type);
        setState(t.state);
        setTitle(t.title);
        setBody(t.body);
        setComments(c);
        setActivity(a);
      } catch (err) {
        if (active)
          setFormError(
            err instanceof ApiError ? err.message : "Failed to load the ticket",
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, ticketId]);

  // Keep the epic dropdown in sync with the selected team.
  useEffect(() => {
    if (!teamId) return;
    let active = true;
    void (async () => {
      try {
        const list = await listEpics(teamId);
        if (active) setEpics(list);
      } catch {
        if (active) setEpics([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [teamId]);

  // Changing the team clears any epic that no longer belongs to it (spec §6).
  const onTeamChange = useCallback(
    (nextTeamId: string) => {
      setTeamId(nextTeamId);
      if (!ticket || ticket.teamId !== nextTeamId) setEpicId(null);
    },
    [ticket],
  );

  function backToBoard() {
    router.push("/");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    const b = body.trim();
    if (!t || !b) {
      setFormError("Title and body are required");
      return;
    }
    setSaving(true);
    setFormError("");
    const input = { teamId, epicId, type, title: t, body: b };
    try {
      if (mode === "create") {
        await createTicket(input);
      } else if (ticketId) {
        await updateTicket(ticketId, { ...input, state });
      }
      backToBoard();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not save the ticket",
      );
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!ticketId) return;
    if (
      !window.confirm(
        "Delete this ticket and its comments? This cannot be undone.",
      )
    )
      return;
    setSaving(true);
    setFormError("");
    try {
      await deleteTicket(ticketId);
      backToBoard();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not delete the ticket",
      );
      setSaving(false);
    }
  }

  // Re-pull the activity feed after any change that appends to it.
  const refreshActivity = useCallback(async () => {
    if (!ticketId) return;
    try {
      setActivity(await listActivity(ticketId));
    } catch {
      // Non-critical; the feed just stays as-is until the next refresh.
    }
  }, [ticketId]);

  async function onAddComment(e: FormEvent) {
    e.preventDefault();
    const trimmed = commentBody.trim();
    if (!trimmed || !ticketId) return;
    setPosting(true);
    setCommentError("");
    try {
      const created = await addComment(ticketId, trimmed);
      setComments((prev) => [...prev, created]);
      setCommentBody("");
      void refreshActivity();
    } catch (err) {
      setCommentError(
        err instanceof ApiError ? err.message : "Could not add the comment",
      );
    } finally {
      setPosting(false);
    }
  }

  function startEditComment(c: Comment) {
    setEditingId(c.id);
    setEditingBody(c.body);
    setCommentError("");
  }

  function cancelEditComment() {
    setEditingId(null);
    setEditingBody("");
  }

  async function saveEditComment(c: Comment) {
    const trimmed = editingBody.trim();
    if (!trimmed || !ticketId) return;
    setCommentError("");
    try {
      const updated = await updateComment(ticketId, c.id, trimmed);
      setComments((prev) => prev.map((x) => (x.id === c.id ? updated : x)));
      cancelEditComment();
      void refreshActivity();
    } catch (err) {
      setCommentError(
        err instanceof ApiError ? err.message : "Could not edit the comment",
      );
    }
  }

  async function onDeleteComment(c: Comment) {
    if (!ticketId) return;
    if (!window.confirm("Delete this comment? This cannot be undone.")) return;
    setCommentError("");
    try {
      await deleteComment(ticketId, c.id);
      setComments((prev) => prev.filter((x) => x.id !== c.id));
      void refreshActivity();
    } catch (err) {
      setCommentError(
        err instanceof ApiError ? err.message : "Could not delete the comment",
      );
    }
  }

  const backTeamName =
    teams.find((t) => t.id === (ticket?.teamId ?? teamId))?.name ?? "board";
  const heading =
    mode === "create" ? "Create ticket" : ticket?.title || "Ticket";
  const withComments = mode === "edit";

  return (
    <section>
      <div className="ticket-panel">
        <Link href="/" className="back-link">
          ← Back to {backTeamName}
        </Link>

        {loading ? (
          <p className="notice">Loading ticket…</p>
        ) : (
          <>
            {/* Toolbar: metadata + title on the left, Delete/Save on the right. */}
            <div className="ticket-toolbar">
              <div>
                <p className="ticket-meta">
                  {ticket ? (
                    <>
                      #{ticket.id.slice(0, 8)} · Created by{" "}
                      {ticket.createdByEmail} · Created{" "}
                      {formatDateTimeUTC(ticket.createdAt)} · Modified{" "}
                      {formatDateTimeUTC(ticket.modifiedAt)}
                    </>
                  ) : (
                    "New ticket"
                  )}
                </p>
                <h1 className="ticket-heading">{heading}</h1>
              </div>
              <div className="ticket-toolbar-actions">
                {mode === "edit" && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-inline"
                    onClick={() => void onDelete()}
                    disabled={saving}
                  >
                    Delete
                  </button>
                )}
                <button
                  type="submit"
                  form="ticket-form"
                  className="btn btn-inline"
                  disabled={saving || !title.trim() || !body.trim()}
                >
                  {saving ? "Saving…" : mode === "create" ? "Create" : "Save"}
                </button>
              </div>
            </div>

            {formError && <p className="error">{formError}</p>}

            <div
              className={
                withComments ? "ticket-detail with-comments" : "ticket-detail"
              }
            >
              <form
                id="ticket-form"
                className="ticket-form"
                onSubmit={onSubmit}
              >
                <div
                  className={
                    mode === "edit" ? "form-grid form-grid-3" : "form-grid"
                  }
                >
                  <div className="field">
                    <label htmlFor="ticket-team">Team</label>
                    <select
                      id="ticket-team"
                      value={teamId}
                      onChange={(e) => onTeamChange(e.target.value)}
                    >
                      {teams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          {tm.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ticket-type">Type</label>
                    <select
                      id="ticket-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as TicketType)}
                    >
                      {TICKET_TYPES.map((v) => (
                        <option key={v} value={v}>
                          {TYPE_LABELS[v]}
                        </option>
                      ))}
                    </select>
                  </div>
                  {mode === "edit" && (
                    <div className="field">
                      <label htmlFor="ticket-state">State</label>
                      <select
                        id="ticket-state"
                        value={state}
                        onChange={(e) =>
                          setState(e.target.value as TicketState)
                        }
                      >
                        {TICKET_STATES.map((s) => (
                          <option key={s} value={s}>
                            {STATE_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="ticket-epic">Epic (optional)</label>
                  <select
                    id="ticket-epic"
                    value={epicId ?? ""}
                    onChange={(e) => setEpicId(e.target.value || null)}
                  >
                    <option value="">— None —</option>
                    {epics.map((ep) => (
                      <option key={ep.id} value={ep.id}>
                        {ep.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ticket-title">Title</label>
                  <input
                    id="ticket-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    autoFocus={mode === "create"}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ticket-body">Body</label>
                  <textarea
                    id="ticket-body"
                    className="ticket-body-input"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
              </form>

              {withComments && (
                <div className="ticket-side">
                  <aside className="comments">
                    <div className="comments-header">
                      <h2>Comments</h2>
                      <span className="count">{comments.length}</span>
                    </div>
                    {comments.length === 0 ? (
                      <p className="notice">No comments yet.</p>
                    ) : (
                      <ul className="comment-list">
                        {comments.map((c) => (
                          <li key={c.id} className="comment">
                            <div className="comment-meta">
                              <strong>{c.authorEmail}</strong>
                              <span>
                                {formatCommentTime(c.createdAt)}
                                {c.editedAt ? " · edited" : ""}
                              </span>
                            </div>
                            {editingId === c.id ? (
                              <div className="comment-edit">
                                <textarea
                                  aria-label="Edit comment"
                                  value={editingBody}
                                  onChange={(e) =>
                                    setEditingBody(e.target.value)
                                  }
                                />
                                <div className="comment-actions">
                                  <button
                                    type="button"
                                    className="btn btn-inline btn-sm"
                                    disabled={!editingBody.trim()}
                                    onClick={() => void saveEditComment(c)}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-inline btn-sm"
                                    onClick={cancelEditComment}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="comment-body">{c.body}</p>
                                {user?.id === c.authorId && (
                                  <div className="comment-actions">
                                    <button
                                      type="button"
                                      className="linklike"
                                      onClick={() => startEditComment(c)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="linklike"
                                      onClick={() => void onDeleteComment(c)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    <form onSubmit={onAddComment} className="comment-form">
                      <label htmlFor="new-comment">Add comment</label>
                      <textarea
                        id="new-comment"
                        placeholder="Write a comment…"
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                      />
                      {commentError && <p className="error">{commentError}</p>}
                      <div className="panel-actions">
                        <button
                          type="submit"
                          className="btn btn-inline"
                          disabled={posting || !commentBody.trim()}
                        >
                          {posting ? "Posting…" : "Post comment"}
                        </button>
                      </div>
                    </form>
                  </aside>

                  <section className="activity">
                    <div className="comments-header">
                      <h2>Activity</h2>
                      <span className="count">{activity.length}</span>
                    </div>
                    {activity.length === 0 ? (
                      <p className="notice">No activity yet.</p>
                    ) : (
                      <ul className="comment-list">
                        {/* Newest first. */}
                        {[...activity].reverse().map((a) => (
                          <li key={a.id} className="comment">
                            <div className="comment-meta">
                              <strong>{a.actorEmail}</strong>
                              <span>{formatCommentTime(a.createdAt)}</span>
                            </div>
                            <p className="comment-body">
                              {describeActivity(a)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
