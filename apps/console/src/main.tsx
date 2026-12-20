// Entry: tokens, fonts, base styles, MSW, theme, router, auth, query client.

import "@outpost/tokens/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/console.css";
import "./styles/auth.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "./router";
import { AuthProvider } from "./auth/AuthContext";
import { initTheme } from "./theme";
import { setBackendReal } from "./api/mode";

initTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

async function realBackendAvailable(): Promise<boolean> {
  try {
    const res = await fetch("/api/healthz", { headers: { Accept: "application/json" } });
    if (!res.ok) return false;
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) return false;
    const body = (await res.json()) as { ok?: boolean };
    return body.ok === true;
  } catch {
    return false;
  }
}

async function enableMocks() {
  // MSW is the fallback API when no local backend answers.
  const { worker } = await import("./api/msw/browser");
  await worker.start({ onUnhandledRequest: "bypass" });
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Missing #root");

async function boot() {
  const realBackend = await realBackendAvailable();
  setBackendReal(realBackend);
  if (!realBackend) {
    await enableMocks();
  }
  createRoot(rootEl!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void boot();
