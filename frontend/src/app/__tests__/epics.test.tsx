import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as epicsApi from "@/lib/epics";
import * as teamsApi from "@/lib/teams";
import { makeStore } from "@/store/store";
import EpicsPage from "@/app/(app)/epics/page";

// Router is a no-op in the test.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Stub the API modules so no network calls happen.
vi.mock("@/lib/teams", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/teams")>();
  return { ...actual, listTeams: vi.fn() };
});
vi.mock("@/lib/epics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/epics")>();
  return {
    ...actual,
    listEpics: vi.fn(),
    createEpic: vi.fn(),
    updateEpic: vi.fn(),
    deleteEpic: vi.fn(),
  };
});

const team: teamsApi.Team = {
  id: "t1",
  name: "Payments",
  ticketCount: 0,
  epicCount: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: "2026-01-01T00:00:00.000Z",
};
const epic: epicsApi.Epic = {
  id: "e1",
  teamId: "t1",
  title: "Checkout reliability",
  description: "Improve checkout errors and recovery",
  ticketCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: "2026-01-02T00:00:00.000Z",
};

function renderEpics() {
  return render(
    <Provider store={makeStore()}>
      <EpicsPage />
    </Provider>,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("EpicsPage", () => {
  it("loads and lists the selected team's epics", async () => {
    vi.mocked(teamsApi.listTeams).mockResolvedValue([team]);
    vi.mocked(epicsApi.listEpics).mockResolvedValue([epic]);
    renderEpics();

    await waitFor(() =>
      expect(screen.getByText("Checkout reliability")).toBeInTheDocument(),
    );
    // The team was auto-selected and its epics fetched.
    expect(epicsApi.listEpics).toHaveBeenCalledWith("t1");
  });

  it("shows an empty state when the team has no epics", async () => {
    vi.mocked(teamsApi.listTeams).mockResolvedValue([team]);
    vi.mocked(epicsApi.listEpics).mockResolvedValue([]);
    renderEpics();

    await waitFor(() =>
      expect(
        screen.getByText(/no epics for this team yet/i),
      ).toBeInTheDocument(),
    );
  });

  it("creates an epic through the panel", async () => {
    vi.mocked(teamsApi.listTeams).mockResolvedValue([team]);
    vi.mocked(epicsApi.listEpics).mockResolvedValue([]);
    vi.mocked(epicsApi.createEpic).mockResolvedValue(epic);
    renderEpics();

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /create epic/i }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: /create epic/i }));
    fireEvent.change(screen.getByLabelText(/title/i), {
      target: { value: "New epic" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(epicsApi.createEpic).toHaveBeenCalledWith({
        teamId: "t1",
        title: "New epic",
        description: undefined,
      }),
    );
  });
});
