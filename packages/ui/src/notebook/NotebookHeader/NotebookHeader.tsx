import type { KernelStatus } from '@outpost/fixtures/types';

export interface NotebookHeaderProps {
  /** Optional title (the landing hero shows one; console notebooks use a markdown cell). */
  title?: string;
  /** File path, e.g. "pipelines/highland_crop_survey.py". */
  path: string;
  /** Extra mono facts after the path, e.g. ["git main", "saved"] or ["python 3.12", "snapshot 41"]. */
  meta?: string[];
  /** Kernel status, shown as words ("kernel idle"). Omit for pipelines. */
  kernel?: KernelStatus;
  /** Button label; the caller swaps it ("Run pipeline" -> "Running…" -> "Ran · 3 cells passed"). */
  runLabel: string;
  running?: boolean;
  onRun: () => void;
  /** Minimum button inline size so label swaps never shift layout. */
  runMinWidth?: string;
}

// Path, kernel status and the run button above a notebook.
export function NotebookHeader({ title, path, meta = [], kernel, runLabel, running = false, onRun, runMinWidth = '14rem' }: NotebookHeaderProps) {
  const facts = [path, ...meta, ...(kernel ? [kernel] : [])].join(' · ');
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-4)' }}>
      <div>
        {title && <span style={{ display: 'block', fontFamily: 'var(--font-serif)', fontWeight: 500 }}>{title}</span>}
        <span role="status" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-subtle)' }}>{facts}</span>
      </div>
      <button type="button" onClick={onRun} aria-busy={running || undefined} disabled={running} style={{ minBlockSize: 'var(--target)', minInlineSize: runMinWidth }}>
        {runLabel}
      </button>
    </div>
  );
}
