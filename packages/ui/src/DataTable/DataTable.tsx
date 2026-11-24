import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  align?: 'start' | 'end';
  /** Custom cell. Defaults to row[key]. */
  render?: (row: Row) => ReactNode;
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row, index: number) => string;
  caption?: string;
  /** Tables scroll inside their own box; cap the block size here (rem). */
  maxBlockSize?: string;
  /** "plain" is a hairline HTML table; "grid" is a virtualized grid for large previews (ui-kit lane). */
  variant?: 'plain' | 'grid';
  /** Shown instead of the table when rows is empty. */
  empty?: ReactNode;
}

// Hairline table that scrolls in its own box, so phones never scroll the page sideways.
export function DataTable<Row>({ columns, rows, rowKey, caption, maxBlockSize, empty }: DataTableProps<Row>) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className={styles.wrap} style={maxBlockSize ? { maxBlockSize } : undefined} tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
      <table className={styles.table}>
        {caption && <caption className={styles.caption}>{caption}</caption>}
        <thead>
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={c.align === 'end' ? styles.end : undefined}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={rowKey(row, i)}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'end' ? styles.end : undefined}>
                  {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
