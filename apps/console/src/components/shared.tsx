// Shared bits: page heading row, panel-backed sections with loading /
// empty / error states, and a mono data table wrapper.

import { Link } from "@tanstack/react-router";
import { Panel, Button } from "@outpost/ui";
import type { ReactNode } from "react";
import styles from "../styles/panels.module.css";

export function PageHead({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="pageHead">
      <h1 className="pageTitle">{title}</h1>
      {children ? <div className="actions">{children}</div> : null}
    </div>
  );
}

export function Stack({ children }: { children: ReactNode }) {
  return <div className="colMain">{children}</div>;
}

export function PanelSection({
  title,
  actions,
  loading,
  error,
  empty,
  children,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  loading?: boolean;
  error?: ReactNode;
  empty?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Panel title={title} actions={actions} loading={loading} error={error} empty={empty}>
      {children}
    </Panel>
  );
}

export function MonoTable({
  head,
  children,
  label,
}: {
  head: ReactNode[];
  children: ReactNode;
  label?: string;
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.dataTable} aria-label={label}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function QueryGate({
  isPending,
  isError,
  error,
  isEmpty,
  empty,
  children,
}: {
  isPending: boolean;
  isError: boolean;
  error?: unknown;
  isEmpty?: boolean;
  empty?: ReactNode;
  children: ReactNode;
}) {
  if (isPending) {
    return (
      <div className="toast" role="status" aria-busy="true">
        Loading…
      </div>
    );
  }
  if (isError) {
    return (
      <div className="toast" role="alert">
        {(error as Error)?.message ?? "Something went wrong."}
      </div>
    );
  }
  if (isEmpty) {
    return <>{empty ?? <div className="toast">Nothing here yet.</div>}</>;
  }
  return <>{children}</>;
}

export { Link, Button };
