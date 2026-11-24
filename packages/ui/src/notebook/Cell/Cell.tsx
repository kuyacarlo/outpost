import type { ReactNode } from 'react';
import type { CellState, ExecCount } from '@outpost/fixtures/types';
import styles from './Cell.module.css';

export interface CellProps {
  id?: string;
  kind: 'sql' | 'python';
  /** Mono label line, e.g. "sql · block clean_survey". */
  label: string;
  source: string;
  /** Execution count: number, "*" while running, null for never run ("[ ]"). */
  count: ExecCount;
  state: CellState;
  /** Right side of the label line, e.g. "edited · not run". */
  stateLabel?: string | null;
  /** Selected or running cells get the accent bar on the left edge. */
  selected?: boolean;
  /** Editable source (CodeMirror 6, lazy, line numbers off). Read-only when false. */
  editable?: boolean;
  onSourceChange?: (source: string) => void;
  onSelect?: () => void;
  /** Output slot rendered directly under the cell, usually <CellOutput>. */
  output?: ReactNode;
}

/** "[3]", "[*]" or "[ ]". */
export const formatCount = (count: ExecCount, state?: CellState) =>
  `[${state === 'running' ? '*' : count === null ? ' ' : count}]`;

// One code cell row: gutter with the execution count, the cell, and its output underneath.
export function Cell({ id, kind, label, source, count, state, stateLabel, selected = false, onSelect, output }: CellProps) {
  const bar = selected || state === 'running';
  return (
    <div className={styles.row} id={id} data-kind={kind} data-state={state} onClick={onSelect}>
      <span className={styles.gutter} aria-label={`execution count ${formatCount(count, state)}`}>{formatCount(count, state)}</span>
      <div className={`${styles.cell} ${bar ? styles.selected : ''}`}>
        <div className={styles.label}><span>{label}</span><span>{stateLabel ?? ''}</span></div>
        <pre className={styles.code}><code>{source}</code></pre>
      </div>
      {output !== undefined && <div className={styles.output}>{output}</div>}
    </div>
  );
}
