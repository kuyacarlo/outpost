import type { HTMLAttributes, ReactNode } from "react";
import styles from "./NotebookHeader.module.css";

export type KernelStatus = "idle" | "busy" | "error";

export interface NotebookHeaderProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Notebook title (serif). */
  title?: ReactNode;
  /** Path under the title, e.g. "notebooks/yield_vs_rainfall.py". */
  path?: ReactNode;
  /** Kernel status shown as a dot + label. */
  kernel?: KernelStatus;
  kernelLabel?: ReactNode;
  /** Extra meta line, e.g. "python 3.12 · snapshot 41". */
  meta?: ReactNode;
  /** Right slot: run button, actions. */
  actions?: ReactNode;
  /** Warn that cells were edited after the last run. */
  editedNotRun?: boolean;
}

const KERNEL_LABEL: Record<KernelStatus, string> = {
  idle: "idle",
  busy: "busy",
  error: "error",
};

/** Header row above a notebook: title, path, kernel status, run slot, edited flag. */
export function NotebookHeader({
  title,
  path,
  kernel = "idle",
  kernelLabel,
  meta,
  actions,
  editedNotRun = false,
  className,
  ...rest
}: NotebookHeaderProps) {
  return (
    <header className={[styles.header, className].filter(Boolean).join(" ")} {...rest}>
      <div className={styles.left}>
        <div className={styles.titleRow}>
          {title ? <span className={styles.title}>{title}</span> : null}
          {path ? <span className={styles.path}>{path}</span> : null}
        </div>
        <div className={styles.metaRow}>
          <span className={styles.kernel} data-status={kernel}>
            <span className={styles.kernelDot} aria-hidden="true" />
            {kernelLabel ?? KERNEL_LABEL[kernel]}
          </span>
          {meta ? <span className={styles.meta}>{meta}</span> : null}
          {editedNotRun ? (
            <span className={styles.edited} role="status">
              edited · not run
            </span>
          ) : null}
        </div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
