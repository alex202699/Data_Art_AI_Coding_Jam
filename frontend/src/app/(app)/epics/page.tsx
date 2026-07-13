"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import {
  createEpic,
  deleteEpic,
  listEpics,
  updateEpic,
  type Epic,
} from "@/lib/epics";
import { formatTimestamp } from "@/lib/format";
import { listTeams, type Team } from "@/lib/teams";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setSelectedTeam } from "@/store/uiSlice";

type TeamsStatus = "loading" | "ready" | "error";
type EpicsStatus = "idle" | "loading" | "ready" | "error";
type Panel =
  { mode: "closed" } | { mode: "create" } | { mode: "edit"; id: string };

// Epic management (Wireframe 5): pick a team, then list/create/edit/delete its
// epics. The selected team is a persisted UI preference (uiSlice); the epic
// data itself lives on the server and is fetched per team (not persisted).
export default function EpicsPage() {
  const dispatch = useAppDispatch();
  const selectedTeamId = useAppSelector((s) => s.ui.selectedTeamId);

  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsStatus, setTeamsStatus] = useState<TeamsStatus>("loading");

  const [epics, setEpics] = useState<Epic[]>([]);
  const [epicsStatus, setEpicsStatus] = useState<EpicsStatus>("idle");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");

  const [panel, setPanel] = useState<Panel>({ mode: "closed" });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  // Load the team list once (populates the selector).
  useEffect(() => {
    let active = true;
    void (async () => {
      setTeamsStatus("loading");
      try {
        const list = await listTeams();
        if (!active) return;
        setTeams(list);
        setTeamsStatus("ready");
      } catch {
        if (active) setTeamsStatus("error");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Default the selection to the first team when nothing valid is selected.
  useEffect(() => {
    if (
      teamsStatus === "ready" &&
      teams.length > 0 &&
      !teams.some((t) => t.id === selectedTeamId)
    ) {
      dispatch(setSelectedTeam(teams[0].id));
    }
  }, [teamsStatus, teams, selectedTeamId, dispatch]);

  const loadEpics = useCallback(async (teamId: string) => {
    setEpicsStatus("loading");
    setActionError("");
    try {
      setEpics(await listEpics(teamId));
      setEpicsStatus("ready");
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : "Failed to load epics",
      );
      setEpicsStatus("error");
    }
  }, []);

  // Refetch epics whenever the selected team changes.
  useEffect(() => {
    if (selectedTeamId) {
      void loadEpics(selectedTeamId);
    } else {
      setEpics([]);
      setEpicsStatus("idle");
    }
    setPanel({ mode: "closed" });
  }, [selectedTeamId, loadEpics]);

  function openCreate() {
    setPanel({ mode: "create" });
    setTitle("");
    setDescription("");
    setActionError("");
  }

  function openEdit(epic: Epic) {
    setPanel({ mode: "edit", id: epic.id });
    setTitle(epic.title);
    setDescription(epic.description ?? "");
    setActionError("");
  }

  function closePanel() {
    setPanel({ mode: "closed" });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !selectedTeamId || panel.mode === "closed") return;
    setSaving(true);
    setActionError("");
    try {
      if (panel.mode === "create") {
        await createEpic({
          teamId: selectedTeamId,
          title: trimmed,
          description: description.trim() || undefined,
        });
      } else {
        await updateEpic(panel.id, {
          title: trimmed,
          description: description.trim() || undefined,
        });
      }
      closePanel();
      await loadEpics(selectedTeamId);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not save the epic",
      );
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(epic: Epic) {
    if (!selectedTeamId) return;
    setActionError("");
    try {
      await deleteEpic(epic.id);
      await loadEpics(selectedTeamId);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not delete the epic",
      );
    }
  }

  const anyReferenced = epics.some((e) => e.ticketCount > 0);
  const panelOpen = panel.mode !== "closed";

  return (
    <section>
      <div className="page-toolbar">
        <div>
          <h1>Epics</h1>
          <div className="field field-inline">
            <label htmlFor="team-select">Team</label>
            <select
              id="team-select"
              className="toolbar-select"
              value={selectedTeamId ?? ""}
              disabled={teamsStatus !== "ready" || teams.length === 0}
              onChange={(e) => dispatch(setSelectedTeam(e.target.value))}
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-inline"
          disabled={!selectedTeamId}
          onClick={openCreate}
        >
          + Create epic
        </button>
      </div>

      {teamsStatus === "error" && (
        <p className="error">Failed to load teams. Reload the page to retry.</p>
      )}

      {teamsStatus === "ready" && teams.length === 0 && (
        <p className="notice">
          No teams yet. Create one on the{" "}
          <Link href="/teams">Teams screen</Link> before adding epics.
        </p>
      )}

      {actionError && <p className="error">{actionError}</p>}

      {teams.length > 0 && (
        <div className={panelOpen ? "epic-layout with-panel" : "epic-layout"}>
          <div>
            {epicsStatus === "loading" && (
              <p className="notice">Loading epics…</p>
            )}

            {epicsStatus === "error" && (
              <div>
                <p className="error">{loadError}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-inline"
                  onClick={() =>
                    selectedTeamId && void loadEpics(selectedTeamId)
                  }
                >
                  Retry
                </button>
              </div>
            )}

            {epicsStatus === "ready" && epics.length === 0 && (
              <p className="notice">
                No epics for this team yet. Use “Create epic” to add one.
              </p>
            )}

            {epicsStatus === "ready" && epics.length > 0 && (
              <div className="table-card">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Tickets</th>
                      <th>Modified</th>
                      <th className="col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {epics.map((epic) => {
                      const referenced = epic.ticketCount > 0;
                      return (
                        <tr key={epic.id}>
                          <td>
                            <strong>{epic.title}</strong>
                            {epic.description && (
                              <div className="subtitle">{epic.description}</div>
                            )}
                          </td>
                          <td>{epic.ticketCount}</td>
                          <td>{formatTimestamp(epic.modifiedAt)}</td>
                          <td>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEdit(epic)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={`Delete ${epic.title}`}
                                disabled={referenced}
                                title={
                                  referenced
                                    ? "Tickets reference this epic"
                                    : undefined
                                }
                                onClick={() => void onDelete(epic)}
                              >
                                ✕
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {anyReferenced && (
                  <p className="help-text">
                    Delete is disabled while tickets reference the epic.
                  </p>
                )}
              </div>
            )}
          </div>

          {panelOpen && (
            <form className="edit-panel" onSubmit={onSave}>
              <h2>{panel.mode === "create" ? "Create epic" : "Edit epic"}</h2>
              <div className="field">
                <label htmlFor="epic-title">Title</label>
                <input
                  id="epic-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="epic-description">Description (optional)</label>
                <textarea
                  id="epic-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="panel-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-inline"
                  onClick={closePanel}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-inline"
                  disabled={saving || !title.trim()}
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
