import type { HTMLAttributes, ReactNode } from "react";
import styles from "./MarkdownCell.module.css";

export interface MarkdownCellProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "content"> {
  /** Heading text for the markdown cell. */
  heading?: ReactNode;
  /** Body content: string renders as a paragraph, ReactNode renders as-is. */
  content?: ReactNode;
  /** Full custom body; overrides `content`. */
  children?: ReactNode;
}

/** Prose cell: serif heading + muted body, aligned to the cell column (no `cell` fill). */
export function MarkdownCell({ heading, content, children, className, ...rest }: MarkdownCellProps) {
  return (
    <div className={[styles.row, className].filter(Boolean).join(" ")} {...rest}>
      <span className={styles.gutter} aria-hidden="true" />
      <div className={styles.col}>
        {heading !== undefined && heading !== null ? (
          <h3 className={styles.heading}>{heading}</h3>
        ) : null}
        {children !== undefined && children !== null ? (
          <div className={styles.body}>{children}</div>
        ) : typeof content === "string" ? (
          <p className={styles.body}>{content}</p>
        ) : content !== undefined && content !== null ? (
          <div className={styles.body}>{content}</div>
        ) : null}
      </div>
    </div>
  );
}
