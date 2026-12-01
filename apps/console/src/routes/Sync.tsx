// /sync — hub/bucket/USB cards, queue, history, never-synced, Retry, Export.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Tag } from "@outpost/ui";
import { api } from "../api/client";
import { PageHead, MonoTable, QueryGate } from "../components/shared";
import type {
  NeverSyncedItem,
  SyncHistoryItem,
  SyncQueueItem,
  SyncTarget,
} from "@outpost/fixtures";
import panels from "../styles/panels.module.css";

interface SyncData {
  targets: SyncTarget[];
  queue: SyncQueueItem[];
  history: SyncHistoryItem[];
  neverSynced: NeverSyncedItem[];
  retries: number;
}

const TARGET_STATUS: Record<SyncTarget["status"], { label: string; tone: "success" | "info" | "danger" | "muted" }> = {
  connected: { label: "connected", tone: "success" },
  waiting: { label: "waiting for link", tone: "info" },
  offline: { label: "offline", tone: "danger" },
  "not-configured": { label: "not configured", tone: "muted" },
  error: { label: "error", tone: "danger" },
};

const QUEUE_STATUS_COLOR: Record<SyncQueueItem["status"], string> = {
  queued: "var(--text-muted)",
  writing: "var(--info)",
  done: "var(--success)",
  failed: "var(--danger)",
};

export function SyncPage() {
  const qc = useQueryClient();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["sync"],
    queryFn: () => api.get<SyncData>("/api/sync"),
  });
  const [retryLabel, setRetryLabel] = useState("Retry link");
  const [usbLabel, setUsbLabel] = useState("Export 3 bundles to USB");

  const retry = async () => {
    setRetryLabel("No link. Retrying");
    await api.post("/api/sync/retry");
    void qc.invalidateQueries({ queryKey: ["sync"] });
  };

  const exportUsb = async () => {
    setUsbLabel("Written to field-ssd");
    await api.post("/api/sync/export-usb");
    void qc.invalidateQueries({ queryKey: ["sync"] });
  };

  return (
    <>
      <PageHead title="Sync">
        <Button variant="secondary" onClick={retry} minWidth="15rem">
          {retryLabel}
        </Button>
      </PageHead>

      <QueryGate
        isPending={isPending}
        isError={isError}
        error={error}
        isEmpty={!data}
        empty={<div className="toast">Sync data unavailable.</div>}
      >
        {data ? (
          <>
            <div className="targetCards">
              {data.targets.map((t) => {
                const st = TARGET_STATUS[t.status];
                return (
                  <div key={t.id} className="targetCard">
                    <div className="targetHead">
                      <span>{t.name}</span>
                      <Tag tone={st.tone}>{st.label}</Tag>
                    </div>
                    <span className="targetDetail">{t.detail}</span>
                  </div>
                );
              })}
            </div>

            <div className="twoCol">
              <div className="colMain">
                <section
                  aria-label="Queue"
                  style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
                >
                  <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>Queue</h2>
                  </header>
                  <MonoTable
                    label="Sync queue"
                    head={["bundle", "tables", "size", "created", "destination", "status"]}
                  >
                    {data.queue.map((q) => (
                      <tr key={q.bundle}>
                        <td>{q.bundle}</td>
                        <td className="muted">{q.tables}</td>
                        <td className="num">{q.sizeMb} MB</td>
                        <td className="muted">{new Date(q.createdAt).toLocaleString()}</td>
                        <td className="muted">{q.destination}</td>
                        <td style={{ color: QUEUE_STATUS_COLOR[q.status] }}>
                          {q.status === "failed" ? "✕ failed" : q.status === "queued" ? "queued" : q.status}
                          {q.status === "failed" ? (
                            <>
                              {" "}
                              <button type="button" className="linkButton" style={{ minHeight: "2rem" }} onClick={retry}>
                                Retry
                              </button>
                            </>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </MonoTable>
                </section>

                <section
                  aria-label="History"
                  style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
                >
                  <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)" }}>
                    <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>History</h2>
                  </header>
                  <MonoTable label="Sync history" head={["bundle", "route", "sent", "result"]}>
                    {data.history.map((h, i) => (
                      <tr key={`${h.bundle}-${i}`}>
                        <td>{h.bundle}</td>
                        <td className="muted">{h.route}</td>
                        <td className="muted">{h.sentAt}</td>
                        <td style={{ color: h.result === "verified" ? "var(--success)" : h.result === "failed" ? "var(--danger)" : "var(--text-muted)" }}>
                          {h.result === "verified" ? "✓ verified" : h.result === "failed" ? "✕ failed" : "pending"}
                        </td>
                      </tr>
                    ))}
                  </MonoTable>
                </section>
              </div>

              <div className="colSideWide">
                <section
                  aria-label="Sneakernet"
                  style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
                >
                  <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)" }}>
                    <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>Sneakernet</h2>
                  </header>
                  <div className="panelBodyTight">
                    <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
                      Signs all queued bundles and writes them to the drive. Import them at the hub with{" "}
                      <code style={{ color: "var(--text)" }}>outpost import</code>.
                    </p>
                    <Button variant="primary" onClick={exportUsb} minWidth="15rem">
                      {usbLabel}
                    </Button>
                  </div>
                </section>

                <section
                  aria-label="Never synced"
                  style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
                >
                  <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)" }}>
                    <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>Never synced</h2>
                  </header>
                  <div className={panels.panelRows}>
                    {data.neverSynced.map((n) => (
                      <div key={n.table} className="checkRow" style={{ padding: "0.625rem 1.125rem" }}>
                        <span className="mono">{n.table}</span>
                        <Tag tone={n.tag.includes("PII") ? "info" : "muted"}>{n.tag}</Tag>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </>
        ) : null}
      </QueryGate>
    </>
  );
}
