import type { HTMLAttributes } from "react";
import styles from "./RunTimeline.module.css";

export type RunStatus = "passed" | "failed" | "running";

export interface TimelineRun {
  id: string;
  /** Pipeline/notebook name for the row label. */
  label: string;
  /** Position 0..1 across the 24h window. */
  position: number;
  status: RunStatus;
  /** Time label shown in the accessible name, e.g. "18:00". */
  time: string;
  /** Optional extra info in the accessible name, e.g. "1.8s". */
  detail?: string;
  /** Link target; renders the mark as an anchor. */
  href?: string;
}

export interface RunTimelineProps extends HTMLAttributes<HTMLElement> {
  runs: TimelineRun[];
}

const STATUS_BG: Record<RunStatus, string> = {
  passed: "var(--success)",
  failed: "var(--danger)",
  running: "var(--accent)",
};

/** 24h run strip: one row per pipeline, marks are links with status in the name. */
export function RunTimeline({ runs, className, ...rest }: RunTimelineProps) {
  // Group runs by label, preserving order.
  const rows = new Map<string, TimelineRun[]>();
  for (const run of runs) {
    const list = rows.get(run.label) ?? [];
    list.push(run);
    rows.set(run.label, list);
  }
  return (
    <section aria-label="Runs, last 24 hours" className={[styles.section, className].filter(Boolean).join(" ")} {...rest}>
      <div className={styles.body}>
        {[...rows.entries()].map(([label, rowRuns]) => (
          <div key={label} className={styles.row}>
            <span className={styles.label}>{label}</span>
            <div className={styles.track}>
              {[25, 50, 75].map((p) => (
                <span key={p} className={styles.tick} style={{ left: `${p}%` }} aria-hidden="true" />
              ))}
              {rowRuns.map((run) => {
                const name = `${run.label} ${run.time} · ${run.status}${run.detail ? ` · ${run.detail}` : ""}`;
                const style = {
                  left: `${Math.min(100, Math.max(0, run.position * 100))}%`,
                  background: STATUS_BG[run.status],
                };
                return run.href ? (
                  <a
                    key={run.id}
                    href={run.href}
                    className={styles.mark}
                    style={style}
                    aria-label={name}
                    title={name}
                  />
                ) : (
                  <span
                    key={run.id}
                    className={styles.mark}
                    style={style}
                    role="img"
                    aria-label={name}
                    title={name}
                  />
                );
              })}
            </div>
          </div>
        ))}
        <div className={styles.axis} aria-hidden="true">
          <span className={styles.labelSpacer} />
          <div className={styles.axisLabels}>
            <span>19:00</span>
            <span>01:00</span>
            <span>07:00</span>
            <span>13:00</span>
            <span>now</span>
          </div>
        </div>
      </div>
    </section>
  );
}
