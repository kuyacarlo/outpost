// /pipelines — list of pipelines (redirects conceptually; the canvas uses
// Console.dc.html for the detail). This page lists pipelines and links in.

import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Panel } from "@outpost/ui";
import { api } from "../api/client";
import { PageHead, MonoTable } from "../components/shared";

interface PipelineSummary {
  id: string;
  name: string;
  path: string;
  description: string;
  schedule: string | null;
  lastRun: { status: string; startedAt: string; durationMs?: number } | null;
}

export function PipelinesPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["pipelines"],
    queryFn: () => api.get<{ data: PipelineSummary[] }>("/api/pipelines"),
  });
  const pipelines = data?.data ?? [];

  return (
    <>
      <PageHead title="Pipelines" />
      <Panel
        title="Pipelines"
        loading={isPending}
        error={isError ? (error as Error).message : undefined}
        empty={!isPending && !pipelines.length ? "No pipelines yet." : undefined}
      >
        <MonoTable
          label="Pipelines"
          head={["name", "schedule", "last run", "status"]}
        >
          {pipelines.map((p) => (
            <tr key={p.id}>
              <td>
                <Link
                  to="/pipelines/$id"
                  params={{ id: p.id }}
                  style={{ color: "var(--text)", textDecoration: "none", fontWeight: 500 }}
                >
                  {p.name}
                </Link>
                <div className="meta" style={{ marginTop: "0.125rem" }}>{p.path}</div>
              </td>
              <td className="muted">{p.schedule ?? "none"}</td>
              <td className="muted">
                {p.lastRun ? new Date(p.lastRun.startedAt).toLocaleString() : "never"}
              </td>
              <td>
                <span
                  style={{
                    color:
                      p.lastRun?.status === "passed"
                        ? "var(--success)"
                        : p.lastRun?.status === "failed"
                          ? "var(--danger)"
                          : "var(--text-muted)",
                  }}
                >
                  {p.lastRun ? p.lastRun.status : "never"}
                </span>
              </td>
            </tr>
          ))}
        </MonoTable>
      </Panel>
    </>
  );
}
