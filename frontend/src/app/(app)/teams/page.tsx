"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import {
  createTeam,
  deleteTeam,
  listTeams,
  renameTeam,
  type Team,
} from "@/lib/teams";

type Status = "loading" | "ready" | "error";

// Team management (Wireframe 4): list all teams with reference counts, create,
// rename inline, and delete — with deletion disabled while a team is in use.
export default function TeamsPage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setTeams(await listTeams());
      setStatus("ready");
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : "Failed to load teams",
      );
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setNewName("");
    setCreateError("");
    setShowCreate(true);
  }

  const closeCreate = useCallback(() => {
    setShowCreate(false);
  }, []);

  // Close the create-team popover on Escape (it has no dimmed backdrop).
  useEffect(() => {
    if (!showCreate) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeCreate();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showCreate, closeCreate]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setCreateError("");
    setCreating(true);
    try {
      await createTeam(name);
      closeCreate();
      await load();
    } catch (err) {
      setCreateError(
        err instanceof ApiError ? err.message : "Could not create the team",
      );
    } finally {
      setCreating(false);
    }
  }

  function startEdit(team: Team) {
    setEditId(team.id);
    setEditName(team.name);
    setActionError("");
  }

  function cancelEdit() {
    setEditId(null);
    setEditName("");
  }

  async function saveEdit(id: string) {
    const name = editName.trim();
    if (!name) return;
    setActionError("");
    try {
      await renameTeam(id, name);
      cancelEdit();
      await load();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not rename the team",
      );
    }
  }

  async function onDelete(team: Team) {
    setActionError("");
    try {
      await deleteTeam(team.id);
      await load();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not delete the team",
      );
    }
  }

  const anyReferenced = teams.some((t) => t.ticketCount + t.epicCount > 0);

  return (
    <section className="popover-anchor">
      <div className="page-toolbar">
        <div>
          <h1>Teams</h1>
          <p className="help-text">
            All verified users can view and manage all teams.
          </p>
        </div>
        <button type="button" className="btn btn-inline" onClick={openCreate}>
          + Create team
        </button>
      </div>

      {actionError && <p className="error">{actionError}</p>}

      {status === "loading" && <p className="notice">Loading teams…</p>}

      {status === "error" && (
        <div>
          <p className="error">{loadError}</p>
          <button
            type="button"
            className="btn btn-secondary btn-inline"
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      )}

      {status === "ready" && teams.length === 0 && (
        <p className="notice">
          No teams yet. Use “Create team” to add your first one.
        </p>
      )}

      {status === "ready" && teams.length > 0 && (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Tickets</th>
                <th>Epics</th>
                <th>Modified</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => {
                const referenced = team.ticketCount + team.epicCount > 0;
                const editing = editId === team.id;
                return (
                  <tr key={team.id}>
                    <td>
                      {editing ? (
                        <input
                          aria-label="Team name"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <strong>{team.name}</strong>
                      )}
                    </td>
                    <td>{team.ticketCount}</td>
                    <td>{team.epicCount}</td>
                    <td>{formatTimestamp(team.modifiedAt)}</td>
                    <td>
                      <div className="row-actions">
                        {editing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void saveEdit(team.id)}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={cancelEdit}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => startEdit(team)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={referenced}
                              title={
                                referenced
                                  ? "This team contains tickets or epics"
                                  : undefined
                              }
                              onClick={() => void onDelete(team)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {anyReferenced && (
            <p className="help-text">
              Delete is disabled while a team contains tickets or epics.
            </p>
          )}
        </div>
      )}

      {showCreate && (
        <div className="create-popover" role="dialog" aria-label="Create team">
          <div className="create-popover-head">
            <h2>Create team</h2>
            <button
              type="button"
              className="create-popover-close"
              aria-label="Close"
              onClick={closeCreate}
            >
              ✕
            </button>
          </div>
          <form onSubmit={onCreate}>
            <div className="field">
              <label htmlFor="team-name">Team name</label>
              <div className="create-row">
                <input
                  id="team-name"
                  autoFocus
                  placeholder="e.g. Platform Engineering"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-inline"
                  disabled={creating || !newName.trim()}
                >
                  {creating ? "Creating…" : "Create"}
                </button>
              </div>
            </div>
            {createError && <p className="error">{createError}</p>}
          </form>
        </div>
      )}
    </section>
  );
}
