// Code-based TanStack Router: all console routes + auth gate.

import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import { useAuth } from "./auth/AuthContext";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./routes/Login";
import { WelcomePage } from "./routes/Welcome";
import { OverviewPage } from "./routes/Overview";
import { PipelinesPage } from "./routes/Pipelines";
import { PipelineDetailPage } from "./routes/PipelineDetail";
import { NotebooksPage } from "./routes/Notebooks";
import { NotebookDetailPage } from "./routes/NotebookDetail";
import { TableDetailPage } from "./routes/TableDetail";
import { SyncPage } from "./routes/Sync";
import { SettingsPage } from "./routes/Settings";
import { Error500Page } from "./routes/Error500";
import { NotFoundPage } from "./routes/NotFound";
import { ErrorBoundary } from "./components/ErrorBoundary";

const PUBLIC_PATHS = ["/login", "/500", "/404"];

function AuthGate() {
  const { user, loading, firstBoot } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (loading) {
    return (
      <div className="centerPage" role="status">
        <span className="meta">Loading…</span>
      </div>
    );
  }
  if (!user && !isPublic) {
    return <Navigate to="/login" />;
  }
  if (user && pathname === "/login") {
    return <Navigate to={firstBoot ? "/welcome" : "/overview"} />;
  }
  if (user && firstBoot && !pathname.startsWith("/welcome") && !isPublic) {
    return <Navigate to="/welcome" />;
  }
  if (isPublic) {
    return <Outlet />;
  }
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

const rootRoute = createRootRoute({
  component: () => (
    <ErrorBoundary>
      <AuthGate />
    </ErrorBoundary>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
});

const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/welcome",
  component: WelcomePage,
});

const overviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/overview",
  component: OverviewPage,
});

const pipelinesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pipelines",
  component: PipelinesPage,
});

const pipelineDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pipelines/$id",
  component: PipelineDetailPage,
});

const notebooksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notebooks",
  component: NotebooksPage,
});

const notebookDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notebooks/$id",
  component: NotebookDetailPage,
});

const tablesIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tables",
  beforeLoad: () => {
    throw redirect({
      to: "/tables/$ns/$name",
      params: { ns: "clean", name: "join_weather" },
    });
  },
});

const tableDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tables/$ns/$name",
  component: TableDetailPage,
});

const syncRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sync",
  component: SyncPage,
});

const settingsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  beforeLoad: () => {
    throw redirect({ to: "/settings/$section", params: { section: "account" } });
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings/$section",
  component: SettingsPage,
});

const errorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/500",
  component: Error500Page,
});

const notFoundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/404",
  component: NotFoundPage,
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  welcomeRoute,
  overviewRoute,
  pipelinesRoute,
  pipelineDetailRoute,
  notebooksRoute,
  notebookDetailRoute,
  tablesIndexRoute,
  tableDetailRoute,
  syncRoute,
  settingsIndexRoute,
  settingsRoute,
  errorRoute,
  notFoundRoute,
]);

export const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL === "/app/" ? "/app" : "/",
  defaultPreload: "intent",
  defaultNotFoundComponent: NotFoundPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
