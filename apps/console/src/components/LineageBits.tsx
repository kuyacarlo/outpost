// Lineage helpers: map fixture LineageGraph → LineageRail nodes, and a
// horizontal chain view for the Tables › Lineage tab.

import { LineageRail, type LineageNode, type LineageNodeStatus } from "@outpost/ui";
import type { LineageGraph, LineageNode as FxNode } from "@outpost/fixtures";

const STATUS_MAP: Record<FxNode["status"], LineageNodeStatus> = {
  pending: "pending",
  running: "running",
  done: "done",
  stale: "stale",
  failed: "failed",
};

export function toRailNodes(graph: LineageGraph, liveStatus?: Record<string, FxNode["status"]>): LineageNode[] {
  return graph.nodes.map((n) => {
    const status = liveStatus?.[n.id] ?? n.status;
    const rows = n.rows !== undefined ? ` · ${n.rows.toLocaleString()} rows` : "";
    return {
      id: n.id,
      label: `${n.namespace}.${n.name}`,
      status: `${n.kind}${rows}${status === "done" ? " · ✓" : status === "failed" ? " · ✕" : status === "running" ? " · …" : ""}`,
      statusKind: STATUS_MAP[status],
    };
  });
}

export function LineageRailView({
  graph,
  liveStatus,
}: {
  graph: LineageGraph;
  liveStatus?: Record<string, FxNode["status"]>;
}) {
  return <LineageRail label="Lineage" nodes={toRailNodes(graph, liveStatus)} />;
}
