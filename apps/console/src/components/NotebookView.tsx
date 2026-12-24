// Shared notebook renderer: NotebookHeader + Cell/MarkdownCell family from
// @outpost/ui, with CodeMirror editing and live run state.

import { useCallback, useState } from "react";
import {
  Button,
  Cell,
  CellOutput,
  CellOutputHtml,
  MarkdownCell,
  NotebookHeader,
  SyntaxCode,
  type CellCount,
  type CellState as UiCellState,
} from "@outpost/ui";
import type {
  CellOutput as FixtureOutput,
  NotebookCell,
} from "@outpost/fixtures";
import { CodeCellEditor } from "./CodeCellEditor";
import type { RunEngine } from "../run/useRunEngine";
import styles from "../styles/notebook.module.css";

function toUiState(s: string): UiCellState {
  switch (s) {
    case "running":
      return "running";
    case "done":
      return "done";
    case "error":
      return "error";
    case "stale":
      return "stale";
    default:
      return "idle";
  }
}

function OutputView({ output }: { output: FixtureOutput }) {
  if (output.type === "result") {
    const color =
      output.glyph === "✓"
        ? "var(--success)"
        : output.glyph === "✕"
          ? "var(--danger)"
          : "var(--text-subtle)";
    return (
      <CellOutput variant="result">
        <span style={{ color }} aria-hidden="true">
          {output.glyph}{" "}
        </span>
        {output.text}
      </CellOutput>
    );
  }
  if (output.type === "bars") {
    const max = Math.max(...output.items.map((i) => i.value), 1);
    return (
      <CellOutput variant="bars" caption={output.caption}>
        {output.items.map((item) => (
          <div key={item.label} className={styles.barRow}>
            <span className={styles.barLabel}>{item.label}</span>
            <span className={styles.barTrack}>
              <span
                className={styles.barFill}
                style={{ width: `${(item.value / max) * 100}%` }}
              />
            </span>
            <span className={styles.barValue}>{item.display}</span>
          </div>
        ))}
      </CellOutput>
    );
  }
  if (output.type === "table") {
    return (
      <CellOutput variant="table" caption={output.caption}>
        <div className={styles.tableScroll}>
          <table className={styles.outTable}>
            <thead>
              <tr>
                {output.columns.map((c) => (
                  <th
                    key={c.name}
                    scope="col"
                    style={{ textAlign: c.align ?? "left" }}
                  >
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {output.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      style={{
                        textAlign: output.columns[j]?.align ?? "left",
                      }}
                    >
                      {cell ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CellOutput>
    );
  }
  if (output.type === "html") {
    return <CellOutputHtml html={output.html} title={output.title} caption={output.title} />;
  }
  // image outputs: render alt text placeholder (offline-safe)
  return (
    <CellOutput variant="result">
      <span className="muted">{output.alt}</span>
    </CellOutput>
  );
}

export interface NotebookViewProps {
  title: string;
  path: string;
  language?: string;
  kernel?: { status: string; name: string };
  snapshot?: number;
  dirty?: boolean;
  neverRun?: boolean;
  cells: NotebookCell[];
  engine: RunEngine;
  runLabel?: string;
  onRunAll?: () => void;
  headerActions?: React.ReactNode;
  /** When true, cells are editable via CodeMirror (pipelines/notebooks detail). */
  editable?: boolean;
  selectedCellId?: string | null;
  onSelectCell?: (id: string | null) => void;
  onCellEdit?: (cellId: string, source: string) => void;
  onCellRun?: (cellId: string) => void;
}

export function NotebookView({
  title,
  path,
  language,
  kernel,
  snapshot,
  dirty,
  neverRun,
  cells,
  engine,
  runLabel,
  onRunAll,
  headerActions,
  editable = false,
  selectedCellId,
  onSelectCell,
  onCellEdit,
  onCellRun,
}: NotebookViewProps) {
  const [localEdits, setLocalEdits] = useState<Record<string, string>>({});

  const handleEdit = useCallback(
    (cellId: string, source: string) => {
      setLocalEdits((prev) => ({ ...prev, [cellId]: source }));
      onCellEdit?.(cellId, source);
    },
    [onCellEdit],
  );

  const kernelStatus =
    engine.kernel === "busy" ? "busy" : kernel?.status === "stopped" ? "idle" : "idle";

  const meta = [
    path,
    language,
    kernel ? `kernel ${kernel.name}` : null,
    snapshot !== undefined ? `snapshot ${snapshot}` : null,
    dirty ? "edited · unsaved" : null,
    neverRun ? "never run" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className={styles.notebook} aria-label={`${title} notebook`}>
      <div className={styles.headerRow}>
        <NotebookHeader
          title={title}
          path={meta}
          kernel={kernelStatus as "idle" | "busy"}
          kernelLabel={engine.running ? "busy" : kernel?.status ?? "idle"}
          editedNotRun={dirty}
          actions={
            <>
              {headerActions}
              {onRunAll ? (
                <Button
                  variant="primary"
                  onClick={onRunAll}
                  loading={engine.running}
                  minWidth="12rem"
                >
                  {runLabel ?? (engine.running ? "Running…" : "Run all")}
                </Button>
              ) : null}
            </>
          }
        />
      </div>
      <div className={styles.cells}>
        {cells.map((cell) => {
          const live = engine.cells[cell.id] ?? {
            count: cell.executionCount,
            state: cell.state,
          };
          const count: CellCount =
            live.count === "*" ? "*" : live.count === null ? " " : (live.count as number);
          const outputs = cell.outputs.map((o, i) => (
            <OutputView key={`${cell.id}-out-${i}`} output={o} />
          ));
          const stateLabel = cell.labelRight;

          if (cell.kind === "markdown") {
            return (
              <MarkdownCell
                key={cell.id}
                heading={cell.heading}
                content={cell.body}
                onClick={() => onSelectCell?.(cell.id)}
              />
            );
          }

          const isSelected = selectedCellId === cell.id;
          const source = localEdits[cell.id] ?? cell.source;

          return (
            <Cell
              key={cell.id}
              kind={cell.kind === "r" ? "r" : cell.kind}
              label={cell.label}
              stateLabel={stateLabel}
              count={count}
              state={toUiState(live.state)}
              selected={isSelected}
              onClick={() => onSelectCell?.(cell.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  onCellRun?.(cell.id);
                }
              }}
              actions={
                onCellRun ? (
                  <button
                    type="button"
                    className="smallButton"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCellRun(cell.id);
                    }}
                    disabled={engine.running}
                    aria-label={`Run ${cell.label} cell`}
                  >
                    Run
                  </button>
                ) : undefined
              }
              output={
                outputs.length > 0 || live.state === "running" ? (
                  <>
                    {live.state === "running" ? (
                      <CellOutput variant="result">
                        <span className="muted" role="status">
                          running…
                        </span>
                      </CellOutput>
                    ) : null}
                    {outputs}
                  </>
                ) : undefined
              }
            >
              {editable ? (
                <CodeCellEditor
                  value={source}
                  kind={cell.kind === "sql" || cell.kind === "r" ? cell.kind : "python"}
                  onChange={(v) => handleEdit(cell.id, v)}
                  ariaLabel={`${cell.label} editor`}
                />
              ) : (
                <SyntaxCode code={source} lang={cell.kind === "sql" ? "sql" : cell.kind === "python" ? "python" : "text"} />
              )}
            </Cell>
          );
        })}
      </div>
    </article>
  );
}
