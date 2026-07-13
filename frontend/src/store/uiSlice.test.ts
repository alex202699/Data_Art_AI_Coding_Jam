import { describe, expect, it } from "vitest";
import {
  clearFilters,
  setSearch,
  setSelectedTeam,
  uiReducer,
  type UiState,
} from "./uiSlice";
import { persistWhitelist } from "./store";

const initial: UiState = {
  selectedTeamId: null,
  filters: { type: null, epicId: null, search: "" },
};

describe("uiSlice", () => {
  it("sets the search filter", () => {
    const next = uiReducer(initial, setSearch("payment"));
    expect(next.filters.search).toBe("payment");
  });

  it("sets the selected team", () => {
    const next = uiReducer(initial, setSelectedTeam("team-1"));
    expect(next.selectedTeamId).toBe("team-1");
  });

  it("clears filters back to defaults", () => {
    const dirty: UiState = {
      selectedTeamId: "team-1",
      filters: { type: "bug", epicId: "e1", search: "x" },
    };
    const next = uiReducer(dirty, clearFilters());
    expect(next.filters).toEqual({ type: null, epicId: null, search: "" });
    // clearFilters leaves the selected team untouched
    expect(next.selectedTeamId).toBe("team-1");
  });
});

describe("persistence config", () => {
  it("persists only the ui slice (auth stays cookie-backed)", () => {
    expect(persistWhitelist).toEqual(["ui"]);
  });
});
