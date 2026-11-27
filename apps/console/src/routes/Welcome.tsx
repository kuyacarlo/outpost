// /welcome — first-run checklist + empty states.

import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { PageHead } from "../components/shared";
import panels from "../styles/panels.module.css";

interface WelcomeStep {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  href: string;
  linkLabel: string;
}

export function WelcomePage() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["welcome"],
    queryFn: () => api.get<{ steps: WelcomeStep[] }>("/api/welcome"),
  });
  const steps = data?.steps ?? [];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <>
      <PageHead title="Set up this node">
        <Link to="/settings/$section" params={{ section: "account" }} className="smallButton" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
          Open settings
        </Link>
      </PageHead>
      <div className="colMain">
        <section aria-label={`Setup, ${doneCount} of ${steps.length} done`} className={panels.panelRows} style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}>
          <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>
              Setup, {doneCount} of {steps.length} done
            </h2>
          </header>
          {isPending ? (
            <div className="toast" role="status">Loading…</div>
          ) : isError ? (
            <div className="toast" role="alert">{(error as Error).message}</div>
          ) : (
            steps.map((s) => (
              <div key={s.id} className="checkRow">
                <div className="checkBody">
                  <span aria-hidden="true" className={s.done ? "checkGlyph checkGlyphDone" : "checkGlyph"}>
                    {s.done ? "✓" : "○"}
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                    <span className="checkTitle">{s.title}</span>
                    <span className="checkDetail">{s.detail}</span>
                  </div>
                </div>
                {s.done ? (
                  <span className="meta" style={{ color: "var(--success)" }}>done</span>
                ) : (
                  <Link to={s.href} style={{ fontSize: "1rem" }}>
                    {s.linkLabel}
                  </Link>
                )}
              </div>
            ))
          )}
        </section>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem" }}>
          <div className="emptyCard">
            <h2>No pipelines yet</h2>
            <p>Pipelines appear here once you add a block.</p>
            <Link to="/pipelines" style={{ fontSize: "1rem" }}>New pipeline</Link>
          </div>
          <div className="emptyCard">
            <h2>No tables yet</h2>
            <p>Tables appear after the first ingest.</p>
            <Link to="/tables" style={{ fontSize: "1rem" }}>Open tables</Link>
          </div>
          <div className="emptyCard">
            <h2>Nothing to sync</h2>
            <p>Bundles queue here after the first table commit.</p>
            <Link to="/sync" style={{ fontSize: "1rem" }}>Open sync</Link>
          </div>
        </div>
      </div>
    </>
  );
}
