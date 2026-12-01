import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Panel.module.css";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Panel title rendered in the header. */
  title?: ReactNode;
  /** Right-aligned header content (buttons, filters). */
  actions?: ReactNode;
  /** Body content. */
  children?: ReactNode;
  /** Loading placeholder shown instead of children. */
  loading?: boolean;
  loadingLabel?: string;
  /** Empty state shown when children are absent. */
  empty?: ReactNode;
  /** Error state shown instead of children. */
  error?: ReactNode;
}

/** Bordered settings/console panel with title, actions and state slots. */
export function Panel({
  title,
  actions,
  children,
  loading = false,
  loadingLabel = "Loading",
  empty,
  error,
  className,
  ...rest
}: PanelProps) {
  return (
    <section className={[styles.panel, className].filter(Boolean).join(" ")} {...rest}>
      {title !== undefined || actions !== undefined ? (
        <header className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </header>
      ) : null}
      <div className={styles.body}>
        {error !== undefined && error !== null ? (
          <div className={styles.state} role="alert">
            {error}
          </div>
        ) : loading ? (
          <div className={styles.state} role="status" aria-busy="true">
            {loadingLabel}
          </div>
        ) : children === undefined || children === null ? (
          empty !== undefined && empty !== null ? (
            <div className={styles.state}>{empty}</div>
          ) : null
        ) : (
          children
        )}
      </div>
    </section>
  );
}
