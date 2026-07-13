import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import { getMe, type User } from "@/lib/auth";

export type AuthStatus =
  "idle" | "loading" | "authenticated" | "unauthenticated";

export interface AuthState {
  user: User | null;
  status: AuthStatus;
}

const initialState: AuthState = {
  user: null,
  status: "idle",
};

// Bootstrap: re-validate the session against the backend (httpOnly cookie is
// the source of truth). Never persisted — always re-fetched on load.
export const fetchMe = createAsyncThunk("auth/fetchMe", async () => {
  return await getMe();
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setUser(state, action: PayloadAction<User>) {
      state.user = action.payload;
      state.status = "authenticated";
    },
    clearAuth(state) {
      state.user = null;
      state.status = "unauthenticated";
    },
    setLoading(state) {
      state.status = "loading";
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMe.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = "authenticated";
      })
      .addCase(fetchMe.rejected, (state) => {
        state.user = null;
        state.status = "unauthenticated";
      });
  },
});

export const { setUser, clearAuth, setLoading } = authSlice.actions;
export const authReducer = authSlice.reducer;
