import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

// Persisted UI preferences (survive refresh via redux-persist). These are
// preferences, never the system of record — real data lives in the backend.
export interface UiState {
  selectedTeamId: string | null;
  filters: {
    type: string | null;
    epicId: string | null;
    search: string;
  };
}

const initialState: UiState = {
  selectedTeamId: null,
  filters: { type: null, epicId: null, search: "" },
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    setSelectedTeam(state, action: PayloadAction<string | null>) {
      state.selectedTeamId = action.payload;
    },
    setTypeFilter(state, action: PayloadAction<string | null>) {
      state.filters.type = action.payload;
    },
    setEpicFilter(state, action: PayloadAction<string | null>) {
      state.filters.epicId = action.payload;
    },
    setSearch(state, action: PayloadAction<string>) {
      state.filters.search = action.payload;
    },
    clearFilters(state) {
      state.filters = { type: null, epicId: null, search: "" };
    },
  },
});

export const {
  setSelectedTeam,
  setTypeFilter,
  setEpicFilter,
  setSearch,
  clearFilters,
} = uiSlice.actions;

export const uiReducer = uiSlice.reducer;
