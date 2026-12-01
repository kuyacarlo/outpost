// /notebooks/:id — list-style notebook page: notebook pattern, run-all.

import { useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { NotebookView } from "../components/NotebookView";
import { useRunEngine } from "../run/useRunEngine";
import { QueryGate } from "../components/shared";
import type { Notebook } from "@outpost/fixtures";
import { useState } from "react";

export function NotebookDetailPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const { data: notebook, isPending, isError, error } = useQuery({
    queryKey: ["notebook", id],
    queryFn: () => api.get<Notebook>(`/api/notebooks/${id}`),
  });
  const engine = useRunEngine(notebook?.cells ?? []);
  const [selectedCell, setSelectedCell] = useState<string | null>(null);

  return (
    <QueryGate
      isPending={isPending}
      isError={isError}
      error={error}
      isEmpty={!notebook}
      empty={<div className="toast">Notebook not found.</div>}
    >
      {notebook ? (
        <NotebookView
          title={notebook.title}
          path={`${notebook.path} · ${notebook.language} · kernel ${notebook.kernel.name}${notebook.snapshot !== undefined ? ` · snapshot ${notebook.snapshot}` : ""}`}
          language={notebook.language}
          kernel={notebook.kernel}
          snapshot={notebook.snapshot}
          dirty={notebook.dirty}
          neverRun={notebook.neverRun}
          cells={notebook.cells}
          engine={engine}
          runLabel={engine.running ? "Running…" : notebook.neverRun ? "Run all" : "Run all"}
          onRunAll={() => {
            void api.post(`/api/notebooks/${id}/run`, {});
            engine.runAll();
          }}
          editable
          selectedCellId={selectedCell}
          onSelectCell={setSelectedCell}
          onCellRun={(cellId) => engine.runCell(cellId)}
        />
      ) : null}
    </QueryGate>
  );
}
