import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TicketEditor } from "@/components/TicketEditor";
import * as epicsApi from "@/lib/epics";
import * as teamsApi from "@/lib/teams";
import * as ticketsApi from "@/lib/tickets";
import { makeStore } from "@/store/store";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Current user is u1.
vi.mock("@/app/providers", () => ({
  useAuth: () => ({ user: { id: "u1", email: "me@example.test" } }),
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
    getTicket: vi.fn(),
    listComments: vi.fn(),
    listActivity: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    addComment: vi.fn(),
  };
});

const ticket: ticketsApi.Ticket = {
  id: "tk1",
  teamId: "t1",
  epicId: null,
  epicTitle: null,
  type: "bug",
  state: "new",
  title: "Payment fails",
  body: "steps",
  createdBy: "u1",
  createdByEmail: "me@example.test",
  createdAt: "2026-01-01T00:00:00.000Z",
  modifiedAt: "2026-01-01T00:00:00.000Z",
};

const mine: ticketsApi.Comment = {
  id: "c1",
  ticketId: "tk1",
  authorId: "u1",
  authorEmail: "me@example.test",
  body: "My comment",
  createdAt: "2026-01-01T00:00:00.000Z",
  editedAt: null,
};
const theirs: ticketsApi.Comment = {
  id: "c2",
  ticketId: "tk1",
  authorId: "u2",
  authorEmail: "other@example.test",
  body: "Their comment",
  createdAt: "2026-01-01T00:00:00.000Z",
  editedAt: null,
};

function renderEditor() {
  return render(
    <Provider store={makeStore()}>
      <TicketEditor mode="edit" ticketId="tk1" />
    </Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(teamsApi.listTeams).mockResolvedValue([
    {
      id: "t1",
      name: "Payments",
      ticketCount: 1,
      epicCount: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      modifiedAt: "2026-01-01T00:00:00.000Z",
    },
  ]);
  vi.mocked(epicsApi.listEpics).mockResolvedValue([]);
  vi.mocked(ticketsApi.getTicket).mockResolvedValue(ticket);
  vi.mocked(ticketsApi.listComments).mockResolvedValue([mine, theirs]);
  vi.mocked(ticketsApi.listActivity).mockResolvedValue([]);
});

describe("TicketEditor comments (edit/delete own)", () => {
  it("shows edit/delete controls only on the current user's comment", async () => {
    renderEditor();
    await waitFor(() =>
      expect(screen.getByText("My comment")).toBeInTheDocument(),
    );

    const mineLi = screen.getByText("My comment").closest(".comment")!;
    expect(
      within(mineLi as HTMLElement).getByRole("button", { name: /edit/i }),
    ).toBeInTheDocument();

    const theirsLi = screen.getByText("Their comment").closest(".comment")!;
    expect(
      within(theirsLi as HTMLElement).queryByRole("button", { name: /edit/i }),
    ).toBeNull();
  });

  it("edits an own comment via the lib and updates the text", async () => {
    vi.mocked(ticketsApi.updateComment).mockResolvedValue({
      ...mine,
      body: "My edited comment",
      editedAt: "2026-01-02T00:00:00.000Z",
    });
    renderEditor();
    await waitFor(() =>
      expect(screen.getByText("My comment")).toBeInTheDocument(),
    );

    const mineLi = screen.getByText("My comment").closest(".comment")!;
    fireEvent.click(
      within(mineLi as HTMLElement).getByRole("button", { name: /edit/i }),
    );
    fireEvent.change(screen.getByLabelText(/edit comment/i), {
      target: { value: "My edited comment" },
    });
    fireEvent.click(
      within(mineLi as HTMLElement).getByRole("button", { name: /^save$/i }),
    );

    await waitFor(() =>
      expect(ticketsApi.updateComment).toHaveBeenCalledWith(
        "tk1",
        "c1",
        "My edited comment",
      ),
    );
    await waitFor(() =>
      expect(screen.getByText("My edited comment")).toBeInTheDocument(),
    );
  });
});
