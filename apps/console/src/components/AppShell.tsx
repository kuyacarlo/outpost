// App shell: TopBar from @outpost/ui wired to the router + auth.
// TopBar only accepts hrefs, so its links are intercepted via a delegated
// click handler scoped to the header element (sign out + internal nav).

import { useNavigate, useRouterState } from "@tanstack/react-router";
import { TopBar, type TopBarTab } from "@outpost/ui";
import { useAuth } from "../auth/AuthContext";
import { common } from "@outpost/fixtures";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { backendIsReal } from "../api/mode";
import type { SyncQueueItem } from "@outpost/fixtures";

const TABS: TopBarTab[] = [
  { label: "Overview", href: "/overview" },
  { label: "Pipelines", href: "/pipelines" },
  { label: "Tables", href: "/tables" },
  { label: "Notebooks", href: "/notebooks" },
  { label: "Sync", href: "/sync" },
  { label: "Settings", href: "/settings/account" },
];

function activeTab(pathname: string): string {
  if (pathname.startsWith("/overview")) return "Overview";
  if (pathname.startsWith("/pipelines")) return "Pipelines";
  if (pathname.startsWith("/tables")) return "Tables";
  if (pathname.startsWith("/notebooks")) return "Notebooks";
  if (pathname.startsWith("/sync")) return "Sync";
  if (pathname.startsWith("/settings")) return "Settings";
  return "Overview";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: syncData } = useQuery({
    queryKey: ["sync"],
    queryFn: () => api.get<{ queue: SyncQueueItem[] }>("/api/sync"),
  });
  const queued = syncData?.queue.filter((q) => q.status === "queued").length;
  const isMockMode = !backendIsReal();
  const publicDemo = import.meta.env.VITE_PUBLIC_DEMO === "true";
  const demoBadge = isMockMode;
  const tabs = TABS.map((t) =>
    t.label === "Sync" && queued !== undefined
      ? { ...t, count: queued }
      : t,
  );

  const onHeaderClick = (e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    e.preventDefault();
    if (href === "#signout") {
      void signOut().then(() => navigate({ to: "/login" }));
    } else if (href && href !== "#") {
      void navigate({ to: href });
    } else {
      void navigate({ to: "/overview" });
    }
  };

  return (
    <div className="shell">
      {/* TopBar renders plain anchors; header click handler routes them. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div onClick={onHeaderClick}>
        <TopBar
          nodeName={common.common.nodeName}
          tabs={tabs}
          activeTab={activeTab(pathname)}
          userName={user?.displayName ?? "[USER NAME]"}
          userHref="/settings/account"
          helpHref="/settings/support"
          logoHref="/overview"
          showSignOut={!publicDemo}
          signOutHref="#signout"
        />
        {demoBadge && (
          <span
            className="demo-badge"
            aria-label="Demo data indicator: mock mode is active"
          >
            Demo data
          </span>
        )}
      </div>
      <main className="main">{children}</main>
    </div>
  );
}
