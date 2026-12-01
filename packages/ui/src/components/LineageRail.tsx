import type { HTMLAttributes, ReactNode } from "react";
import styles from "./LineageRail.module.css";

export type LineageNodeStatus = "pending" | "running" | "done" | "stale" | "failed" | "waiting";

export interface LineageNode {
  id: string;
  /** Node name shown in mono. */
  label: ReactNode;
  /** Status line under the label, e.g. "cell 1 · ✓ tests passed". */
  status?: ReactNode;
  statusKind?: LineageNodeStatus;
}

export interface LineageRailProps extends HTMLAttributes<HTMLElement> {
  /** Accessible name for the rail region. */
  label?: string;
  nodes: LineageNode[];
}

const STATUS_CLASS: Record<LineageNodeStatus, string> = {
  pending: styles.pending,
  running: styles.running,
  done: styles.done,
  stale: styles.stale,
  failed: styles.failed,
  waiting: styles.waiting,
};

/** Vertical lineage rail: dots on a hairline, each with a mono status line. */
export function LineageRail({ label = "Lineage", nodes, className, ...rest }: LineageRailProps) {
  return (
    <section aria-label={label} className={[styles.rail, className].filter(Boolean).join(" ")} {...rest}>
      <ol className={styles.list}>
        {nodes.map((node, i) => {
          const kind = node.statusKind ?? "pending";
          const last = i === nodes.length - 1;
          return (
            <li key={node.id} className={styles.item}>
              {!last ? <span className={styles.connector} aria-hidden="true" /> : null}
              <span
                className={[styles.dot, STATUS_CLASS[kind]].filter(Boolean).join(" ")}
                aria-hidden="true"
              />
              <span className={styles.text}>
                <span className={styles.name}>{node.label}</span>
                {node.status !== undefined ? (
                  <span className={[styles.status, STATUS_CLASS[kind]].filter(Boolean).join(" ")}>
                    {node.status}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
