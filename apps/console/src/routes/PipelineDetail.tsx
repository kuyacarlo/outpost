// /pipelines/:id — notebook pattern + right column (lineage rail + ask).

import { useMemo, useState } from "react";
import { useParams, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@outpost/ui";
import { api } from "../api/client";
import { backendIsReal } from "../api/mode";
import { NotebookView } from "../components/NotebookView";
import { LineageRailView } from "../components/LineageBits";
import { useRunEngine } from "../run/useRunEngine";
import { PageHead, QueryGate } from "../components/shared";
import type { Pipeline, LineageNode } from "@outpost/fixtures";

export function PipelineDetailPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const { data: pipeline, isPending, isError, error } = useQuery({
    queryKey: ["pipeline", id],
    queryFn: () => api.get<Pipeline>(`/api/pipelines/${id}`),
  });

  const engine = useRunEngine(pipeline?.cells ?? []);
  const [selectedCell, setSelectedCell] = useState<string | null>(null);
  const [askQ, setAskQ] = useState("");
  const [askA, setAskA] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  const [lineageLive, setLineageLive] = useState<Record<string, LineageNode["status"]> | undefined>();
  const [realRunning, setRealRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Map lineage nodes to cell-ish statuses: pending → running → done while engine runs.
  const liveStatus = useMemo(() => {
    if (!pipeline) return undefined;
    const base: Record<string, LineageNode["status"]> = {};
    for (const n of pipeline.lineage.nodes) base[n.id] = n.status;
    if (!engine.running) return lineageLive ?? base;
    // During a run, mark nodes pending until engine finishes; simple pass:
    // nodes derived from stale cells become "running" then "done".
    const next = { ...base };
    for (const n of pipeline.lineage.nodes) {
      if (n.status === "stale") next[n.id] = "running";
    }
    return next;
  }, [pipeline, engine.running, lineageLive]);

  const runReal = async () => {
    setRealRunning(true);
    setRunError(null);
    try {
      const res = await api.post<{ run_id?: string }>(`/api/pipelines/${id}/run`, {});
      const runId = res?.run_id;
      if (runId) {
        const deadline = Date.now() + 15 * 60 * 1000;
        for (;;) {
          await new Promise((r) => setTimeout(r, 1000));
          try {
            const run = await api.get<{ status: string }>(`/api/runs/${runId}`);
            await queryClient.invalidateQueries({ queryKey: ["pipeline", id] });
            if (["passed", "failed", "cancelled"].includes(run.status)) break;
          } catch {
            break;
          }
          if (Date.now() > deadline) break;
        }
      }
      await queryClient.invalidateQueries();
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Run failed");
    } finally {
      setRealRunning(false);
    }
  };

  const runPipeline = () => {
    if (backendIsReal()) {
      void runReal();
      return;
    }
    void api.post(`/api/pipelines/${id}/run`, {}).catch(() => undefined);
    engine.runAll();
    // When run completes, flip stale lineage nodes to done.
    const check = setInterval(() => {
      if (!engine.running && pipeline) {
        clearInterval(check);
        setLineageLive(
          Object.fromEntries(
            pipeline.lineage.nodes.map((n) => [
              n.id,
              n.status === "stale" ? "done" : n.status,
            ]),
          ),
        );
      }
    }, 200);
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!askQ.trim() || askBusy) return;
    setAskBusy(true);
    try {
      const res = await api.post<{ answer: string }>("/api/pipelines/ask", {
        question: askQ,
        pipelineId: id,
      });
      setAskA(res.answer);
    } catch {
      setAskA("The assistant is unavailable right now.");
    } finally {
      setAskBusy(false);
    }
  };

  return (
    <>
      <PageHead title={pipeline?.name ?? id}>
        {pipeline ? (
          <Button variant="primary" onClick={runPipeline} loading={engine.running || realRunning} minWidth="14rem">
            {engine.running || realRunning ? "Running…" : "Run pipeline"}
          </Button>
        ) : null}
        {runError ? <span className="muted" style={{ alignSelf: "center" }}>{runError}</span> : null}
      </PageHead>

      <QueryGate
        isPending={isPending}
        isError={isError}
        error={error}
        isEmpty={!pipeline}
        empty={<div className="toast">Pipeline not found.</div>}
      >
        {pipeline ? (
          <div className="twoCol">
            <div style={{ flex: "999 1 44rem", minWidth: 0, maxWidth: "60rem" }}>
              <NotebookView
                title={pipeline.name}
                path={`${pipeline.path} · git main · ${pipeline.lastRun?.status ?? "never run"}`}
                language={pipeline.path.endsWith(".sql") ? "sql" : "python"}
                kernel={{ status: pipeline.lastRun?.status === "running" ? "busy" : "idle", name: "py-3.12-local" }}
                snapshot={pipeline.lastRun?.snapshot}
                cells={pipeline.cells}
                engine={engine}
                runLabel={engine.running ? "Running…" : "Run pipeline"}
                onRunAll={runPipeline}
                editable
                selectedCellId={selectedCell}
                onSelectCell={setSelectedCell}
                onCellRun={(cellId) => engine.runCell(cellId)}
              />
            </div>
            <aside className="colSide" style={{ paddingTop: "0.5rem" }}>
              <section aria-label="Lineage" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <h2 style={{ margin: 0, fontSize: "1.0625rem" }}>Lineage</h2>
                {pipeline.lineage.nodes.length ? (
                  <LineageRailView graph={pipeline.lineage} liveStatus={liveStatus} />
                ) : (
                  <p className="muted">No lineage recorded.</p>
                )}
              </section>
              <section
                aria-label="Ask about this pipeline"
                style={{ display: "flex", flexDirection: "column", gap: "0.625rem", borderTop: "0.0625rem solid var(--border)", paddingTop: "1.5rem" }}
              >
                <form onSubmit={ask} style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
                  <label htmlFor="assist" style={{ fontSize: "1.0625rem", fontWeight: 600 }}>
                    Ask about this pipeline
                  </label>
                  <input
                    id="assist"
                    type="text"
                    value={askQ}
                    onChange={(e) => setAskQ(e.target.value)}
                    placeholder="Why is yield_model stale?"
                    className="input"
                  />
                  <Button type="submit" variant="secondary" loading={askBusy} disabled={!askQ.trim()}>
                    Ask
                  </Button>
                </form>
                <div style={{ minHeight: "6rem" }} aria-live="polite">
                  {askA ? <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>{askA}</p> : null}
                </div>
              </section>
              <p className="meta">
                <Link to="/pipelines" style={{ fontSize: "1rem" }}>All pipelines</Link>
              </p>
            </aside>
          </div>
        ) : null}
      </QueryGate>
    </>
  );
}
