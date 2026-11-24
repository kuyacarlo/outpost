import type { ReactNode } from 'react';
import styles from './Panel.module.css';

export type PanelStatus = 'ready' | 'loading' | 'empty' | 'error';

export interface PanelProps {
  title: string;
  headingLevel?: 2 | 3;
  /** Buttons or links at the right of the title row. */
  actions?: ReactNode;
  /** Which slot to show. Every console panel must handle all four. */
  status: PanelStatus;
  /** Slot shown while loading. Should reserve the ready height (no layout shift). */
  loading?: ReactNode;
  /** Slot shown when there is nothing to list. Says so plainly and offers the next step. */
  empty?: ReactNode;
  /** Slot shown on failure. Never a stack trace. */
  error?: ReactNode;
  /** Retry handler for the default error slot. */
  onRetry?: () => void;
  /** Fixed or minimum block size (rem) for panels whose content swaps. */
  minBlockSize?: string;
  id?: string;
  children?: ReactNode;
}

// Titled section with loading / empty / error slots. Defaults are plain text; screens override.
export function Panel({ title, headingLevel = 2, actions, status, loading, empty, error, onRetry, minBlockSize, id, children }: PanelProps) {
  const H = `h${headingLevel}` as const;
  const body =
    status === 'loading' ? (loading ?? <p className={styles.state} role="status">Loading {title.toLowerCase()}…</p>) :
    status === 'empty' ? (empty ?? <p className={styles.state}>Nothing here yet.</p>) :
    status === 'error' ? (error ?? (
      <div role="alert">
        <p className={styles.state}>Couldn’t load {title.toLowerCase()}.</p>
        {onRetry && <button type="button" onClick={onRetry}>Try again</button>}
      </div>
    )) : children;
  return (
    <section aria-label={title} id={id} className={styles.panel} aria-busy={status === 'loading' || undefined}>
      <div className={styles.head}>
        <H className={styles.title}>{title}</H>
        {actions && <div>{actions}</div>}
      </div>
      <div className={styles.body} style={minBlockSize ? { minBlockSize } : undefined}>{body}</div>
    </section>
  );
}
