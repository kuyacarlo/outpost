// CodeMirror 6 cell editor — one lazy instance per cell, no line numbers.
// Editing is local-only; an edit marks the cell "edited · not run".

import { useEffect, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { sql } from "@codemirror/lang-sql";
import { python } from "@codemirror/lang-python";
import type { CellKind } from "@outpost/fixtures";

export interface CodeCellEditorProps {
  value: string;
  kind: Exclude<CellKind, "markdown">;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  ariaLabel?: string;
}

function langFor(kind: CellKind) {
  if (kind === "sql") return sql();
  if (kind === "python") return python();
  return [];
}

export function CodeCellEditor({
  value,
  kind,
  onChange,
  readOnly = false,
  ariaLabel,
}: CodeCellEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const readOnlyCompartment = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        indentOnInput(),
        bracketMatching(),
        readOnlyCompartment.current.of(EditorState.readOnly.of(readOnly)),
        EditorView.lineWrapping,
        EditorView.theme({
          "&": {
            backgroundColor: "transparent",
            fontSize: "1rem",
            fontFamily: "var(--font-family-mono)",
          },
          ".cm-content": {
            padding: "0.625rem 1rem 0.75rem",
            caretColor: "var(--accent)",
            color: "var(--text)",
          },
          ".cm-gutters": { display: "none" },
          ".cm-focused": { outline: "none" },
          ".cm-selectionBackground, ::selection": {
            backgroundColor: "var(--selection, var(--border-strong))",
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
        langFor(kind),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (e.g. run resets) without clobbering typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnlyCompartment.current.reconfigure(
        EditorState.readOnly.of(readOnly),
      ),
    });
  }, [readOnly]);

  return (
    <div
      ref={hostRef}
      className="cm-host"
      role="textbox"
      aria-label={ariaLabel ?? `${kind} cell editor`}
      aria-multiline="true"
      tabIndex={0}
    />
  );
}
