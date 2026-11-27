import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError } from "../api/client";
import type { User } from "@outpost/fixtures";

interface SessionState {
  user: User | null;
  firstBoot: boolean;
  loading: boolean;
}

interface AuthContextValue extends SessionState {
  signIn: (username: string, password: string) => Promise<{ ok: boolean; error?: string; locked?: boolean; redirect?: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({
    user: null,
    firstBoot: false,
    loading: true,
  });

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ session: { user: User } | null; firstBoot: boolean }>(
        "/api/auth/session",
      );
      setState({
        user: res.session?.user ?? null,
        firstBoot: res.firstBoot,
        loading: false,
      });
    } catch {
      setState({ user: null, firstBoot: false, loading: false });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      try {
        const res = await api.post<{ ok: boolean; user: User; redirect?: string }>(
          "/api/auth/login",
          { username, password },
        );
        setState((s) => ({ ...s, user: res.user }));
        return { ok: true, redirect: res.redirect };
      } catch (e) {
        if (e instanceof ApiError) {
          const payload = e.payload as { error?: string; message?: string } | undefined;
          return {
            ok: false,
            error: payload?.message ?? e.message,
            locked: payload?.error === "locked_out",
          };
        }
        return { ok: false, error: "Sign-in failed." };
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      setState({ user: null, firstBoot: false, loading: false });
    }
  }, []);

  const value = useMemo(
    () => ({ ...state, signIn, signOut, refresh }),
    [state, signIn, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
