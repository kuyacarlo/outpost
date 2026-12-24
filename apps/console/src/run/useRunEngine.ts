// Run simulation: per-cell execution state for notebook/pipeline pages.
// A "run" walks cells in order: each non-markdown cell goes running ([*])
// then done (count increments, output fades in) after ~300-800ms.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NotebookCell, CellState, ExecutionCount } from "@outpost/fixtures";

export interface CellRunState {
  count: ExecutionCount;
  state: CellState;
}

const RUN_MS = [350, 800] as const;
const rand = (min: number, max: number) => min + Math.random() * (max - min);

function nextCount(count: ExecutionCount): ExecutionCount {
  if (count === "*") return count;
  if (typeof count === "number") return count + 1;
  return 1;
}

export interface RunEngine {
  /** Per-cell live state, keyed by cell id. */
  cells: Record<string, CellRunState>;
  running: boolean;
  /** Kernel status for NotebookHeader. */
  kernel: "idle" | "busy" | "stopped";
  /** Highest execution count seen (for [*] → number display). */
  maxCount: number;
  runCell: (cellId: string) => void;
  runAll: () => void;
  reset: (cells: NotebookCell[]) => void;
}

export function useRunEngine(sourceCells: NotebookCell[]): RunEngine {
  const [cells, setCells] = useState<Record<string, CellRunState>>(() =>
    Object.fromEntries(
      sourceCells.map((c) => [
        c.id,
        { count: c.executionCount, state: c.state },
      ]),
    ),
  );
  const [running, setRunning] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const reset = useCallback((next: NotebookCell[]) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setRunning(false);
    setCells(
      Object.fromEntries(
        next.map((c) => [c.id, { count: c.executionCount, state: c.state }]),
      ),
    );
  }, []);

  // Reset only when the cell set actually changes, not on every render's fresh array.
  const cellsSignature = sourceCells
    .map((c) => `${c.id}:${c.executionCount}:${c.state}`)
    .join("|");
  useEffect(() => reset(sourceCells), [cellsSignature, reset]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const patch = useCallback((id: string, p: Partial<CellRunState>) => {
    setCells((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...p },
    }));
  }, []);

  const schedule = useCallback(
    (id: string, onDone?: () => void) => {
      const t1 = setTimeout(() => {
        patch(id, { count: "*", state: "running" });
        const t2 = setTimeout(() => {
          setCells((prev) => {
            const cur = prev[id];
            return {
              ...prev,
              [id]: {
                count: nextCount(cur.count),
                state: cur.state === "error" ? "error" : "done",
              },
            };
          });
          onDone?.();
        }, rand(RUN_MS[0], RUN_MS[1]));
        timers.current.push(t2);
      }, rand(60, 180));
      timers.current.push(t1);
    },
    [patch],
  );

  const runCell = useCallback(
    (cellId: string) => {
      const cell = sourceCells.find((c) => c.id === cellId);
      if (!cell || cell.kind === "markdown") return;
      setRunning(true);
      schedule(cellId, () => setRunning(false));
    },
    [sourceCells, schedule],
  );

  const runAll = useCallback(() => {
    const runnable = sourceCells.filter((c) => c.kind !== "markdown");
    if (runnable.length === 0) return;
    setRunning(true);
    let i = 0;
    const step = () => {
      if (i >= runnable.length) {
        setRunning(false);
        return;
      }
      const cell = runnable[i++];
      schedule(cell.id, step);
    };
    step();
  }, [sourceCells, schedule]);

  const maxCount = useMemo(() => {
    let max = 0;
    for (const c of Object.values(cells)) {
      if (typeof c.count === "number" && c.count > max) max = c.count;
    }
    return max;
  }, [cells]);

  return {
    cells,
    running,
    kernel: running ? "busy" : "idle",
    maxCount,
    runCell,
    runAll,
    reset,
  };
}
