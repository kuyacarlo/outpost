// /overview — 24h run timeline, needs attention, recent runs, freshness.

import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Panel, RunTimeline, Button, type TimelineRun } from "@outpost/ui";
import { api } from "../api/client";
import { PageHead } from "../components/shared";
import { MonoTable } from "../components/shared";
import type {
  AttentionItem,
  FreshnessRow,
  RunEntry,
} from "@outpost/fixtures";
import panels from "../styles/panels.module.css";

function positionOf(startedAt: string): number {
  // 24h window: parse HH:MM, map to 0..1 (19:00 → ~0.2 … now → 1).
  const m = startedAt.match(/T(\d{2}):(\d{2})/);
  if (!m) return 0.5;
  const h = Number(m[1]) + Number(m[2]) / 60;
  // Window starts at 19:00 previous day → 24h later.
  const start = 19;
  const rel = (h - start + 24) % 24;
  return Math.min(1, Math.max(0, rel / 24));
}

function timeLabel(startedAt: string): string {
  const m = startedAt.match(/T(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : startedAt;
}

function statusGlyph(status: RunEntry["status"]): string {
  switch (status) {
    case "passed":
      return "✓ passed";
    case "failed":
      return "✕ failed";
    case "running":
      return "… running";
    default:
      return status;
  }
}

function statusColor(status: RunEntry["status"]): string {
  switch (status) {
    case "passed":
      return "var(--success)";
    case "failed":
      return "var(--danger)";
    default:
      return "var(--text-muted)";
  }
}

function RunAllButton() {
  const [label, setLabel] = useState("Run all pipelines");
  const [busy, setBusy] = useState(false);
  const runAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.get<{ id: string }[]>("/api/pipelines");
      const results = await Promise.allSettled(
        res.map((p) => api.post(`/api/pipelines/${p.id}/run`, {})),
      );
      const queued = results.filter((r) => r.status === "fulfilled").length;
      setLabel(`Queued ${queued} of ${res.length} pipelines`);
    } catch {
      setLabel("Run all pipelines");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="primary" onClick={() => void runAll()} loading={busy} minWidth="15rem">
      {label}
    </Button>
  );
}

export function OverviewPage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["overview"],
    queryFn: () =>
      api.get<{
        runs: RunEntry[];
        recentRuns: RunEntry[];
        attention: AttentionItem[];
        freshness: FreshnessRow[];
      }>("/api/overview"),
  });

  const timelineRuns: TimelineRun[] = (data?.runs ?? []).map((r) => ({
    id: r.id,
    label: r.pipeline,
    position: positionOf(r.startedAt),
    status: r.status === "passed" ? "passed" : r.status === "failed" ? "failed" : "running",
    time: timeLabel(r.startedAt),
    detail: r.durationMs ? `${(r.durationMs / 1000).toFixed(1)}s` : undefined,
    href: `/pipelines/${r.pipeline}`,
  }));

  return (
    <>
      <PageHead title="Overview">
        <Link to="/pipelines" className="smallButton" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
          New pipeline
        </Link>
        <RunAllButton />
      </PageHead>

      <Panel
        title="Runs, last 24 hours"
        loading={isPending}
        error={isError ? (error as Error).message : undefined}
        empty={!isPending && !data?.runs.length ? "No runs in the last 24 hours." : undefined}
      >
        <RunTimeline runs={timelineRuns} />
      </Panel>

      <div className="twoCol">
        <div className="colMain">
          <Panel
            title="Needs attention"
            loading={isPending}
            error={isError ? (error as Error).message : undefined}
            empty={!isPending && !data?.attention.length ? "Nothing needs attention." : undefined}
          >
            <div className={panels.panelRows}>
              {(data?.attention ?? []).map((a) => (
                <div key={a.id} className="checkRow">
                  <div className="checkBody" style={{ flexBasis: "22rem" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", minWidth: 0 }}>
                      <span className="mono" style={{ color: a.severity === "error" ? "var(--danger)" : "var(--text-muted)" }}>
                        {a.severity === "error" ? "✕ " : a.severity === "warning" ? "○ " : "i "}
                        {a.title}
                      </span>
                      <span className="muted">{a.detail}</span>
                    </div>
                  </div>
                  <Link to={a.href} style={{ fontSize: "1rem" }}>
                    {a.href.startsWith("/pipelines") ? "Open pipeline" : a.href.startsWith("/tables") ? "Open table" : "Open sync"}
                  </Link>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Recent runs"
            loading={isPending}
            error={isError ? (error as Error).message : undefined}
            empty={!isPending && !data?.recentRuns.length ? "No runs yet." : undefined}
          >
            <MonoTable
              label="Recent runs"
              head={["pipeline", "trigger", "started", "duration", "status"]}
            >
              {(data?.recentRuns ?? []).map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to="/pipelines/$id" params={{ id: r.pipeline }} style={{ color: "var(--text)", textDecoration: "none" }}>
                      {r.pipeline}
                    </Link>
                  </td>
                  <td className="muted">{r.trigger}</td>
                  <td className="muted">{new Date(r.startedAt).toLocaleString()}</td>
                  <td className="num">{r.durationMs ? `${(r.durationMs / 1000).toFixed(1)}s` : "not run"}</td>
                  <td style={{ color: statusColor(r.status) }}>{statusGlyph(r.status)}</td>
                </tr>
              ))}
            </MonoTable>
          </Panel>
        </div>

        <div className="colSide">
          <Panel
            title="Table freshness"
            loading={isPending}
            error={isError ? (error as Error).message : undefined}
            empty={!isPending && !data?.freshness.length ? "No tables yet." : undefined}
          >
            <div className={panels.panelRows}>
              {(data?.freshness ?? []).map((f) => (
                <div key={f.table} className={panels.panelRow} style={{ flexDirection: "column", alignItems: "flex-start", gap: "0.125rem" }}>
                  <Link to="/tables/$ns/$name" params={{ ns: f.table.split(".")[0], name: f.table.split(".")[1] }} className="mono" style={{ color: "var(--text)", textDecoration: "none" }}>
                    {f.table}
                  </Link>
                  <span
                    className="mono"
                    style={{
                      color:
                        f.status === "fresh"
                          ? "var(--success)"
                          : f.status === "stale"
                            ? "var(--text-muted)"
                            : "var(--danger)",
                    }}
                  >
                    {f.detail}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
