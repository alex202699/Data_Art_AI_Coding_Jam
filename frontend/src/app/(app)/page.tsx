"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/api";
import { listEpics, type Epic } from "@/lib/epics";
import { formatRelative } from "@/lib/format";
import { listTeams, type Team } from "@/lib/teams";
import {
  listTickets,
  STATE_LABELS,
  TICKET_STATES,
  TICKET_TYPES,
  TYPE_LABELS,
  updateTicketState,
  type Ticket,
  type TicketState,
} from "@/lib/tickets";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearFilters,
  setEpicFilter,
  setSearch,
  setSelectedTeam,
  setTypeFilter,
} from "@/store/uiSlice";

type TeamsStatus = "loading" | "ready" | "error";
type BoardStatus = "idle" | "loading" | "ready" | "error";

// Kanban board (Wireframe 1): one team's tickets laid out in five fixed
// workflow columns. Cards are dragged between columns to change state, which is
// persisted immediately. Type/epic/search filters combine with AND logic.
export default function BoardPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const selectedTeamId = useAppSelector((s) => s.ui.selectedTeamId);
  const filters = useAppSelector((s) => s.ui.filters);

  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsStatus, setTeamsStatus] = useState<TeamsStatus>("loading");

  const [epics, setEpics] = useState<Epic[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [boardStatus, setBoardStatus] = useState<BoardStatus>("idle");
  const [loadError, setLoadError] = useState("");
  const [moveError, setMoveError] = useState("");

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<TicketState | null>(null);

  // Load teams once for the selector.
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

  // Default to the first team when nothing valid is selected.
  useEffect(() => {
    if (
      teamsStatus === "ready" &&
      teams.length > 0 &&
      !teams.some((t) => t.id === selectedTeamId)
    ) {
      dispatch(setSelectedTeam(teams[0].id));
    }
  }, [teamsStatus, teams, selectedTeamId, dispatch]);

  const loadBoard = useCallback(async (teamId: string) => {
    setBoardStatus("loading");
    setMoveError("");
    try {
      const [t, e] = await Promise.all([
        listTickets(teamId),
        listEpics(teamId),
      ]);
      setTickets(t);
      setEpics(e);
      setBoardStatus("ready");
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : "Failed to load the board",
      );
      setBoardStatus("error");
    }
  }, []);

  // Refetch whenever the selected team changes.
  useEffect(() => {
    if (selectedTeamId) {
      void loadBoard(selectedTeamId);
    } else {
      setTickets([]);
      setEpics([]);
      setBoardStatus("idle");
    }
  }, [selectedTeamId, loadBoard]);

  // Apply the active filters (AND logic) client-side.
  const visible = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filters.type && t.type !== filters.type) return false;
      if (filters.epicId && t.epicId !== filters.epicId) return false;
      if (needle && !t.title.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [tickets, filters]);

  // Group visible tickets by state, newest-modified first within a column.
  const byState = useMemo(() => {
    const groups: Record<TicketState, Ticket[]> = {
      new: [],
      ready_for_implementation: [],
      in_progress: [],
      ready_for_acceptance: [],
      done: [],
    };
    for (const t of visible) groups[t.state].push(t);
    for (const s of TICKET_STATES) {
      groups[s].sort(
        (a, b) =>
          new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime(),
      );
    }
    return groups;
  }, [visible]);

  // Drop a card into a column: optimistically move it, persist, and roll back
  // to the previous column if the server rejects the change.
  const onDrop = useCallback(
    async (state: TicketState) => {
      const id = draggingId;
      setDraggingId(null);
      setDragOver(null);
      if (!id) return;
      const current = tickets.find((t) => t.id === id);
      if (!current || current.state === state) return;

      const previous = current.state;
      setMoveError("");
      setTickets((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, state, modifiedAt: new Date().toISOString() }
            : t,
        ),
      );
      try {
        const updated = await updateTicketState(id, state);
        setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      } catch (err) {
        // Roll the card back to where it started and surface the failure.
        setTickets((prev) =>
          prev.map((t) => (t.id === id ? { ...t, state: previous } : t)),
        );
        setMoveError(
          err instanceof ApiError
            ? err.message
            : "Could not move the ticket. It was returned to its column.",
        );
      }
    },
    [draggingId, tickets],
  );

  const selectedTeam = teams.find((t) => t.id === selectedTeamId);

  return (
    <section>
      <div className="page-toolbar">
        <div>
          <div className="field field-inline">
            <label htmlFor="board-team">Team</label>
            <select
              id="board-team"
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
          onClick={() => router.push("/tickets/new")}
        >
          + New ticket
        </button>
      </div>

      {teamsStatus === "error" && (
        <p className="error">Failed to load teams. Reload the page to retry.</p>
      )}

      {teamsStatus === "ready" && teams.length === 0 && (
        <p className="notice">
          No teams yet. Create one on the{" "}
          <Link href="/teams">Teams screen</Link> before adding tickets.
        </p>
      )}

      {selectedTeam && (
        <>
          <div className="board-filters">
            <div className="field field-inline board-search">
              <label htmlFor="filter-search">Search</label>
              <input
                id="filter-search"
                type="search"
                placeholder="Search title…"
                value={filters.search}
                onChange={(e) => dispatch(setSearch(e.target.value))}
              />
            </div>
            <div className="field field-inline">
              <label htmlFor="filter-type">Type</label>
              <select
                id="filter-type"
                className="toolbar-select"
                value={filters.type ?? ""}
                onChange={(e) =>
                  dispatch(setTypeFilter(e.target.value || null))
                }
              >
                <option value="">All types</option>
                {TICKET_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {TYPE_LABELS[v]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field field-inline">
              <label htmlFor="filter-epic">Epic</label>
              <select
                id="filter-epic"
                className="toolbar-select"
                value={filters.epicId ?? ""}
                onChange={(e) =>
                  dispatch(setEpicFilter(e.target.value || null))
                }
              >
                <option value="">All epics</option>
                {epics.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => dispatch(clearFilters())}
            >
              Clear
            </button>
            <span className="filter-count">
              {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"}
            </span>
          </div>

          {moveError && <p className="error">{moveError}</p>}

          {boardStatus === "loading" && (
            <p className="notice">Loading board…</p>
          )}

          {boardStatus === "error" && (
            <div>
              <p className="error">{loadError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-inline"
                onClick={() => selectedTeamId && void loadBoard(selectedTeamId)}
              >
                Retry
              </button>
            </div>
          )}

          {boardStatus === "ready" && (
            <div className="board">
              {TICKET_STATES.map((state) => {
                const cards = byState[state];
                return (
                  <div
                    key={state}
                    className={
                      dragOver === state
                        ? "board-column drag-over"
                        : "board-column"
                    }
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(state);
                    }}
                    onDragLeave={() =>
                      setDragOver((cur) => (cur === state ? null : cur))
                    }
                    onDrop={() => void onDrop(state)}
                  >
                    <div className="board-column-header">
                      <span>{STATE_LABELS[state]}</span>
                      <span className="count">{cards.length}</span>
                    </div>
                    <div className="board-column-body">
                      {cards.map((t) => (
                        <article
                          key={t.id}
                          className="ticket-card"
                          draggable
                          onDragStart={() => setDraggingId(t.id)}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOver(null);
                          }}
                          onClick={() => router.push(`/tickets/${t.id}`)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(`/tickets/${t.id}`);
                            }
                          }}
                        >
                          <span className="type-tag">
                            {TYPE_LABELS[t.type]}
                          </span>
                          <p className="ticket-card-title">{t.title}</p>
                          <div className="ticket-card-foot">
                            <span className="ticket-card-epic">
                              {t.epicTitle ? `Epic: ${t.epicTitle}` : "No epic"}
                            </span>
                            <span className="ticket-card-time">
                              {formatRelative(t.modifiedAt)}
                            </span>
                          </div>
                        </article>
                      ))}
                      {cards.length === 0 && (
                        <p className="board-empty">No tickets</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
