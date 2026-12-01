import type { HTMLAttributes, ReactNode } from "react";
import styles from "./DataTable.module.css";

export interface DataTableColumn<T> {
  /** Unique key. */
  key: string;
  /** Header label. */
  header: ReactNode;
  /** Cell renderer; defaults to row[key]. */
  render?: (row: T) => ReactNode;
  /** Right-align numeric columns in mono. */
  numeric?: boolean;
}

export interface DataTableProps<T> extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  columns: DataTableColumn<T>[];
  rows: T[];
  /** Row key extractor. */
  rowKey: (row: T, index: number) => string | number;
  /** Empty state when rows is empty. */
  empty?: ReactNode;
  /** Make the header sticky within a scroll container. */
  stickyHeader?: boolean;
  /** Accessible name for the table. */
  label?: string;
}

/** Hairline-row data table; numeric columns are mono and right-aligned. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  stickyHeader = false,
  label,
  className,
  ...rest
}: DataTableProps<T>) {
  return (
    <div className={[styles.wrap, className].filter(Boolean).join(" ")} {...rest}>
      <table className={styles.table} aria-label={label}>
        <thead className={stickyHeader ? styles.sticky : undefined}>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={[styles.th, col.numeric ? styles.numeric : ""].filter(Boolean).join(" ")}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className={styles.emptyCell}>
                {empty ?? "No rows"}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={rowKey(row, i)}>
                {columns.map((col) => {
                  const value = col.render
                    ? col.render(row)
                    : (row as Record<string, ReactNode>)[col.key];
                  return (
                    <td
                      key={col.key}
                      className={[styles.td, col.numeric ? styles.numeric : ""].filter(Boolean).join(" ")}
                    >
                      {value}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
