// /tables/:ns/:table — catalog tree + Schema/Preview/Snapshots/Lineage tabs.

import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@outpost/ui";
import { api } from "../api/client";
import { LineageRailView } from "../components/LineageBits";
import { PageHead, MonoTable, QueryGate } from "../components/shared";
import type { CatalogNode, TableDetail } from "@outpost/fixtures";

type Tab = "schema" | "preview" | "snaps" | "lineage";

function CatalogTree({ activeNs, activeName }: { activeNs: string; activeName: string }) {
  const { data } = useQuery({
    queryKey: ["tables-catalog"],
    queryFn: () => api.get<CatalogNode[]>("/api/tables/catalog"),
  });
  const tree = data ?? [];
  return (
    <nav className="catalog" aria-label="Table catalog">
      {tree.map((ns) => (
        <div key={ns.name}>
          <span className="catalogNs">▾ {ns.name}</span>
          {(ns.children ?? []).map((t) => {
            const fq = `${ns.name}.${t.name}`;
            const active = ns.name === activeNs && t.name === activeName;
            return (
              <Link
                key={fq}
                to="/tables/$ns/$name"
                params={{ ns: ns.name, name: t.name }}
                className={`catalogTable${active ? " catalogTableActive" : ""}`}
                aria-current={active ? "true" : undefined}
              >
                {t.name}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function TableDetailPage() {
  const { ns = "", name = "" } = useParams({ strict: false }) as { ns: string; name: string };
  const [tab, setTab] = useState<Tab>("schema");
  const [exported, setExported] = useState(false);

  const { data: table, isPending, isError, error } = useQuery({
    queryKey: ["table", ns, name],
    queryFn: () => api.get<TableDetail>(`/api/tables/${ns}/${name}`),
  });

  const tabs: { id: Tab; label: string }[] = [
    { id: "schema", label: "Schema" },
    { id: "preview", label: "Preview" },
    { id: "snaps", label: "Snapshots" },
    { id: "lineage", label: "Lineage" },
  ];

  return (
    <>
      <PageHead title={table ? table.fqName : `${ns}.${name}`}>
        {table ? (
          <>
            <Link
              to="/notebooks/$id"
              params={{ id: "yield_vs_rainfall" }}
              className="smallButton"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
            >
              Query in notebook
            </Link>
            <Button
              variant="secondary"
              onClick={async () => {
                await api.post(`/api/tables/${ns}/${name}/export`);
                setExported(true);
                setTimeout(() => setExported(false), 2500);
              }}
            >
              {exported ? "Exported to exports/" : "Export Parquet"}
            </Button>
          </>
        ) : null}
      </PageHead>

      <div className="twoCol" style={{ alignItems: "flex-start" }}>
        <CatalogTree activeNs={ns} activeName={name} />
        <div className="colMain" style={{ flexBasis: "40rem" }}>
          <QueryGate
            isPending={isPending}
            isError={isError}
            error={error}
            isEmpty={!table}
            empty={<div className="toast">Table not found.</div>}
          >
            {table ? (
              <>
                <div className="chips">
                  <span className="chip">{table.format}</span>
                  <span className="chip">{table.rowCount.toLocaleString()} rows</span>
                  <span className="chip">snapshot {table.currentSnapshot}</span>
                  {table.tags.map((t) => (
                    <span
                      key={t}
                      className={`chip${t.includes("de-identified") ? " chipOk" : ""}`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <section
                  aria-label="Table detail"
                  style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
                >
                  <div role="tablist" aria-label="Table detail" className="tabs">
                    {tabs.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        className={`tab${tab === t.id ? " tabActive" : ""}`}
                        onClick={() => setTab(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="tabPanel">
                    {tab === "schema" ? (
                      <MonoTable
                        label="Schema"
                        head={["column", "type", "tests", "from"]}
                      >
                        {table.schema.map((c) => (
                          <tr key={c.name}>
                            <td>{c.name}</td>
                            <td className="muted">{c.type}</td>
                            <td>
                              {c.tests.every((t) => t.status === "none") ? (
                                <span className="subtle">none</span>
                              ) : (
                                <span className="statusOk">
                                  ✓ {c.tests.filter((t) => t.status === "passed").map((t) => t.name).join(", ")}
                                </span>
                              )}
                            </td>
                            <td className="muted">{c.from}</td>
                          </tr>
                        ))}
                      </MonoTable>
                    ) : null}
                    {tab === "preview" ? (
                      <>
                        <MonoTable
                          label="Preview"
                          head={table.preview.columns}
                        >
                          {table.preview.rows.map((row, i) => (
                            <tr key={i}>
                              {row.map((cell, j) => (
                                <td key={j} className={typeof cell === "number" ? "num" : ""}>
                                  {cell ?? ""}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </MonoTable>
                        <p className="meta" style={{ padding: "0.625rem 1.125rem", margin: 0 }}>
                          sample data · {table.preview.rows.length} of {table.rowCount.toLocaleString()} rows
                        </p>
                      </>
                    ) : null}
                    {tab === "snaps" ? (
                      <MonoTable label="Snapshots" head={["snapshot", "committed", "rows"]}>
                        {table.snapshots.map((s) => (
                          <tr key={s.id}>
                            <td>
                              {s.id}
                              {s.current ? " · current" : ""}
                            </td>
                            <td className="muted">{new Date(s.committedAt).toLocaleString()}</td>
                            <td className="num">{s.rows.toLocaleString()}</td>
                          </tr>
                        ))}
                      </MonoTable>
                    ) : null}
                    {tab === "lineage" ? (
                      <div style={{ padding: "1.125rem" }}>
                        <LineageRailView graph={table.lineage} />
                      </div>
                    ) : null}
                  </div>
                </section>
              </>
            ) : null}
          </QueryGate>
        </div>
      </div>
    </>
  );
}
