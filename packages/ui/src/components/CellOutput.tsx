import type { HTMLAttributes, ReactNode } from "react";
import styles from "./CellOutput.module.css";

export type CellOutputVariant = "table" | "bars" | "result";

export interface CellOutputProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CellOutputVariant;
  /** Caption line, e.g. "preview · 4 of 1,251 rows". */
  caption?: ReactNode;
  children?: ReactNode;
}

/**
 * Cell output on the page ground. `table` = hairline rows, `bars` = info bars,
 * `result` = one-line status with a glyph. Space is reserved via min-height.
 */
export function CellOutput({ variant = "result", caption, children, className, ...rest }: CellOutputProps) {
  return (
    <div
      className={[styles.output, styles[variant], className].filter(Boolean).join(" ")}
      {...rest}
    >
      {caption ? <div className={styles.caption}>{caption}</div> : null}
      {children}
    </div>
  );
}
