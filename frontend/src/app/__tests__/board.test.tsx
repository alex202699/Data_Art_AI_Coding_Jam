import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as epicsApi from "@/lib/epics";
import * as teamsApi from "@/lib/teams";
import * as ticketsApi from "@/lib/tickets";
import { makeStore } from "@/store/store";
import BoardPage from "@/app/(app)/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/teams", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/teams")>();
  return { ...actual, listTeams: vi.fn() };
});
vi.mock("@/lib/epics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/epics")>();
  return { ...actual, listEpics: vi.fn() };
});
vi.mock("@/lib/tickets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tickets")>();
  return {
    ...actual,
    listTickets: vi.fn(),
    updateTicketState: vi.fn(),
  };
});

const team: teamsApi.Team = {
  id: "t1",
  name: "Payments",
  ticketCount: 2,
  epicCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: "2026-01-01T00:00:00.000Z",
};

function makeTicket(
  id: string,
  overrides: Partial<ticketsApi.Ticket> = {},
): ticketsApi.Ticket {
  return {
    id,
    teamId: "t1",
    epicId: null,
    epicTitle: null,
    type: "bug",
    state: "new",
    title: `Ticket ${id}`,
    body: "body",
    createdBy: "u1",
    createdByEmail: "dev@example.test",
    createdAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function renderBoard() {
  return render(
    <Provider store={makeStore()}>
      <BoardPage />
    </Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(teamsApi.listTeams).mockResolvedValue([team]);
  vi.mocked(epicsApi.listEpics).mockResolvedValue([]);
});

describe("BoardPage", () => {
  it("loads the selected team's tickets into their state columns", async () => {
    vi.mocked(ticketsApi.listTickets).mockResolvedValue([
      makeTicket("a", { state: "new", title: "Fix login" }),
      makeTicket("b", { state: "in_progress", title: "Add search" }),
    ]);
    renderBoard();

    await waitFor(() =>
      expect(screen.getByText("Fix login")).toBeInTheDocument(),
    );
    expect(screen.getByText("Add search")).toBeInTheDocument();
    // The team was auto-selected and its tickets fetched.
    expect(ticketsApi.listTickets).toHaveBeenCalledWith("t1");
    // All five workflow columns are present.
    expect(screen.getByText("Ready for Implementation")).toBeInTheDocument();
    expect(screen.getByText("Ready for Acceptance")).toBeInTheDocument();
  });

  it("filters tickets by a case-insensitive title search", async () => {
    vi.mocked(ticketsApi.listTickets).mockResolvedValue([
      makeTicket("a", { title: "Fix login" }),
      makeTicket("b", { title: "Add search" }),
    ]);
    renderBoard();

    await waitFor(() =>
      expect(screen.getByText("Fix login")).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText(/search/i), {
      target: { value: "LOGIN" },
    });
    expect(screen.getByText("Fix login")).toBeInTheDocument();
    expect(screen.queryByText("Add search")).not.toBeInTheDocument();
  });

  it("persists a state change when a card is dropped on another column", async () => {
    vi.mocked(ticketsApi.listTickets).mockResolvedValue([
      makeTicket("a", { state: "new", title: "Fix login" }),
    ]);
    vi.mocked(ticketsApi.updateTicketState).mockResolvedValue(
      makeTicket("a", { state: "in_progress", title: "Fix login" }),
    );
    renderBoard();

    await waitFor(() =>
      expect(screen.getByText("Fix login")).toBeInTheDocument(),
    );

    // Simulate the native drag from the card to the "In Progress" column.
    const card = screen.getByText("Fix login").closest(".ticket-card")!;
    const column = screen.getByText("In Progress").closest(".board-column")!;
    fireEvent.dragStart(card);
    fireEvent.dragOver(column);
    fireEvent.drop(column);

    await waitFor(() =>
      expect(ticketsApi.updateTicketState).toHaveBeenCalledWith(
        "a",
        "in_progress",
      ),
    );
  });
});
