// /notebooks — list + notebook pattern (detail via /notebooks/$id).

import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { PageHead, QueryGate } from "../components/shared";
import panels from "../styles/panels.module.css";

interface NotebookSummary {
  id: string;
  path: string;
  title: string;
  language: string;
  kernel: { status: string; name: string };
  dirty: boolean;
  neverRun: boolean;
  editedAt: string;
  cellCount: number;
}

export function NotebooksPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["notebooks"],
    queryFn: () => api.get<{ data: NotebookSummary[] }>("/api/notebooks"),
  });
  const notebooks = data?.data ?? [];

  return (
    <>
      <PageHead title="Notebooks" />
      <div className="twoCol" style={{ alignItems: "flex-start" }}>
        <nav aria-label="Notebooks" style={{ flex: "1 1 14rem", minWidth: 0 }}>
          <h2 style={{ margin: "0 0 0.5rem", fontSize: "1.0625rem" }}>Notebooks</h2>
          <QueryGate
            isPending={isPending}
            isError={isError}
            error={error}
            isEmpty={!notebooks.length}
            empty={<p className="muted">No notebooks yet.</p>}
          >
            <ul className={panels.panelRows} style={{ listStyle: "none", margin: 0, padding: 0, fontSize: "1rem", border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)" }}>
              {notebooks.map((n) => (
                <li key={n.id} style={{ padding: "0.5rem 0.875rem", borderBottom: "0.0625rem solid var(--border)" }}>
                  <Link
                    to="/notebooks/$id"
                    params={{ id: n.id }}
                    style={{
                      color: n.dirty ? "var(--text)" : "var(--text-muted)",
                      fontWeight: n.dirty ? 600 : 400,
                      textDecoration: "none",
                      display: "block",
                    }}
                  >
                    {n.title}
                  </Link>
                  <span className="meta">
                    {n.dirty ? "edited " : "edited "}
                    {new Date(n.editedAt).toLocaleDateString()}
                    {n.neverRun ? " · never run" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </QueryGate>
        </nav>
        <div className="colMain" style={{ flexBasis: "44rem" }}>
          <p className="muted">
            Pick a notebook on the left to open it. Cells run with the kernel; outputs appear under each cell.
          </p>
        </div>
      </div>
    </>
  );
}
