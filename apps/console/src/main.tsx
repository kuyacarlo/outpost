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

initTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

async function enableMocks() {
  // This pass has no backend; MSW is the API in dev, preview and tests.
  const { worker } = await import("./api/msw/browser");
  await worker.start({ onUnhandledRequest: "bypass" });
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Missing #root");

void enableMocks().then(() => {
  createRoot(rootEl).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
