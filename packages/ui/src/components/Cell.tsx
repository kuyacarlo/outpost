import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Cell.module.css";

export type CellKind = "sql" | "python" | "r" | "markdown";
export type CellState = "idle" | "running" | "done" | "error" | "stale";
/** Execution count: number, "*" running, " " never run. */
export type CellCount = number | "*" | " ";

export interface CellProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  kind?: CellKind;
  /** Mono label line, e.g. "sql · block clean_survey". */
  label?: ReactNode;
  /** State text at the right of the label row, e.g. "edited · not run". */
  stateLabel?: ReactNode;
  count?: CellCount;
  state?: CellState;
  selected?: boolean;
  /** Right-side slot for cell actions. */
  actions?: ReactNode;
  /** Code content; rendered inside the cell body. */
  children?: ReactNode;
  /** Output slot rendered under the cell on the page ground. */
  output?: ReactNode;
}

function formatCount(count: CellCount | undefined): string {
  if (count === undefined) return "[ ]";
  if (typeof count === "number") return `[${count}]`;
  return `[${count}]`;
}

/**
 * Notebook cell: 4rem mono count gutter + `cell` fill body + optional output.
 * Selected/running cells get the accent left bar. Output reserves space.
 */
export function Cell({
  kind,
  label,
  stateLabel,
  count,
  state = "idle",
  selected = false,
  actions,
  children,
  output,
  className,
  ...rest
}: CellProps) {
  const active = selected || state === "running";
  const cls = [
    styles.row,
    active ? styles.active : "",
    state === "running" ? styles.running : "",
    state === "error" ? styles.error : "",
    state === "stale" ? styles.stale : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const kindLabel = kind ?? (typeof label === "string" ? label.split("·")[0].trim() : undefined);

  return (
    <div className={cls} data-cell-state={state} data-kind={kind} {...rest}>
      <span className={styles.count} aria-hidden="true">
        {formatCount(count)}
      </span>
      <div className={styles.cellCol}>
        <article className={styles.cell} aria-label={kindLabel ? `${kindLabel} cell` : "cell"}>
          <header className={styles.labelRow}>
            <span className={styles.label}>
              {label}
              {state === "running" ? <span className={styles.runningDot} aria-hidden="true" /> : null}
            </span>
            <span className={styles.labelRight}>
              {stateLabel}
              {actions}
            </span>
          </header>
          <div className={styles.body}>{children}</div>
        </article>
        {output !== undefined && output !== null ? (
          <div className={styles.output} data-testid="cell-output">
            {output}
          </div>
        ) : null}
      </div>
    </div>
  );
}
