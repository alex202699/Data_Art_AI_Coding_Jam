"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { login as loginApi, logout as logoutApi, type User } from "@/lib/auth";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { clearAuth, fetchMe, setUser } from "@/store/authSlice";
import { makePersistor, makeStore, type AppStore } from "@/store/store";
import type { Persistor } from "redux-persist";

// Bootstraps auth once the store is mounted: re-validate the session cookie.
function AuthBootstrap({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    void dispatch(fetchMe());
  }, [dispatch]);
  return <>{children}</>;
}

// Root client provider: creates the store once and wires redux-persist.
export function StoreProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<AppStore>(undefined);
  const persistorRef = useRef<Persistor>(undefined);
  if (!storeRef.current) {
    storeRef.current = makeStore();
    persistorRef.current = makePersistor(storeRef.current);
  }

  return (
    <Provider store={storeRef.current}>
      <PersistGate loading={null} persistor={persistorRef.current!}>
        <AuthBootstrap>{children}</AuthBootstrap>
      </PersistGate>
    </Provider>
  );
}

export interface UseAuth {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

// Compatibility hook backed by Redux — same shape the components already use.
// login/logout call the API here and dispatch plain reducers, re-throwing so
// callers keep their ApiError handling (createAsyncThunk would serialize it).
export function useAuth(): UseAuth {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const status = useAppSelector((s) => s.auth.status);

  return {
    user,
    loading: status === "idle" || status === "loading",
    login: async (email, password) => {
      const loggedIn = await loginApi(email, password);
      dispatch(setUser(loggedIn));
    },
    logout: async () => {
      await logoutApi();
      dispatch(clearAuth());
    },
    refresh: async () => {
      await dispatch(fetchMe()).unwrap();
    },
  };
}
