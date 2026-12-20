package consoleapi

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"outpost/backend/internal/dag"
	"outpost/backend/internal/model"
)

// specFromNotebook converts a notebook document's executable cells into a
// linear engine DAG: top-to-bottom, each cell depending on the previous one
// (fresh-kernel semantics, T1-NB-ORDER). Python cells run raw against the
// worker's db/query/inputs/result namespace; cells using notebook-only APIs
// (outpost.*, polars) fail honestly at execution time.
func specFromNotebook(nb map[string]any) (model.PipelineSpec, error) {
	cells := asSlice(nb["cells"])
	spec := model.PipelineSpec{
		ID:          "nb-" + asString(nb["id"]),
		Name:        asString(nb["title"]),
		Description: asString(nb["path"]),
	}
	prev := ""
	for _, item := range cells {
		cell := asMap(item)
		kind := asString(cell["kind"])
		if kind != "sql" && kind != "python" {
			continue
		}
		id := asString(cell["id"])
		if id == "" {
			id = fmt.Sprintf("cell-%d", len(spec.Tasks)+1)
		}
		src := asString(cell["source"])
		var task model.TaskSpec
		if kind == "sql" {
			out := blockOutputName(src)
			tests := cellTests(src)
			if out == "" {
				tests = nil
			}
			task = model.TaskSpec{
				ID:          id,
				Type:        "sql",
				Query:       translateSQL(src),
				OutputTable: out,
				Tests:       tests,
			}
		} else {
			task = model.TaskSpec{ID: id, Type: "python", Code: src}
		}
		if prev != "" {
			task.DependsOn = []string{prev}
		}
		spec.Tasks = append(spec.Tasks, task)
		prev = id
	}
	if len(spec.Tasks) == 0 {
		return spec, fmt.Errorf("notebook has no executable cells")
	}
	return spec, nil
}

// taskOutputsToCellOutputs converts an engine task output into notebook cell
// outputs matching the fixture CellOutput shapes.
func taskOutputsToCellOutputs(out any, ts model.TaskState) []any {
	m, ok := out.(map[string]any)
	if !ok {
		return []any{map[string]any{"type": "result", "glyph": "✓", "text": summarizeAny(out)}}
	}
	switch m["type"] {
	case "table":
		cols, _ := m["columns"].([]any)
		rows, _ := m["rows"].([]any)
		columns := make([]any, 0, len(cols))
		for i, c := range cols {
			name, _ := c.(string)
			align := "left"
			if columnNumeric(rows, i) {
				align = "right"
			}
			columns = append(columns, map[string]any{"name": name, "align": align})
		}
		flat := make([]any, 0, len(rows))
		for _, r := range rows {
			if rr, ok := r.([]any); ok {
				flat = append(flat, rr)
			}
		}
		caption := fmt.Sprintf("%d rows", len(flat))
		if tests, ok := m["tests"].([]any); ok && len(tests) > 0 {
			passed := 0
			for _, tv := range tests {
				if tm, ok2 := tv.(map[string]any); ok2 && tm["status"] == "passed" {
					passed++
				}
			}
			caption += fmt.Sprintf(" · %d/%d tests passed", passed, len(tests))
		}
		return []any{map[string]any{
			"type": "table", "columns": columns, "rows": flat, "caption": caption,
		}}
	case "result":
		text := ""
		if ra, ok := m["rows_affected"]; ok {
			text = fmt.Sprintf("%v rows affected", ra)
		} else if stdout, ok := m["stdout"].(string); ok && stdout != "" {
			text = strings.TrimSpace(stdout)
		} else {
			text = summarizeAny(m["result"])
		}
		if tests, ok := m["tests"].([]any); ok && len(tests) > 0 {
			passed := 0
			for _, tv := range tests {
				if tm, ok2 := tv.(map[string]any); ok2 && tm["status"] == "passed" {
					passed++
				}
			}
			text += fmt.Sprintf(" · %d/%d tests passed", passed, len(tests))
		}
		glyph := "✓"
		return []any{map[string]any{"type": "result", "glyph": glyph, "text": text}}
	default:
		return []any{map[string]any{"type": "result", "glyph": "✓", "text": summarizeAny(m)}}
	}
}

func columnNumeric(rows []any, idx int) bool {
	seen := false
	for _, r := range rows {
		rr, ok := r.([]any)
		if !ok || idx >= len(rr) || rr[idx] == nil {
			continue
		}
		switch rr[idx].(type) {
		case float64, int, int64:
			seen = true
		default:
			return false
		}
	}
	return seen
}

func summarizeAny(v any) string {
	if v == nil {
		return "done"
	}
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Sprintf("%v", v)
	}
	s := string(b)
	if len(s) > 400 {
		s = s[:400] + "…"
	}
	return s
}

// runNotebookReal executes a notebook's cells top-to-bottom through the
// engine, synchronously, then writes execution counts, states and outputs
// back into the stored notebook document.
func (a *API) runNotebookReal(id string) (map[string]any, error) {
	if a.st == nil || a.eng == nil {
		return nil, fmt.Errorf("engine unavailable")
	}
	raw, err := a.kv.get("notebooks", []any{})
	if err != nil {
		return nil, err
	}
	var target map[string]any
	for _, item := range asSlice(raw) {
		if asString(asMap(item)["id"]) == id {
			target = asMap(item)
			break
		}
	}
	if target == nil {
		return nil, fmt.Errorf("notebook not found")
	}

	spec, err := specFromNotebook(target)
	if err != nil {
		return nil, err
	}
	order, err := dag.Order(spec)
	if err != nil {
		return nil, err
	}
	runID := newRunID()
	if _, err := a.st.CreateRun(runID, spec.ID, map[string]any{}, spec, order); err != nil {
		return nil, err
	}
	a.eng.ExecuteRun(context.Background(), runID)
	run, err := a.st.GetRun(runID)
	if err != nil {
		return nil, err
	}
	taskState := map[string]model.TaskState{}
	for _, t := range run.Tasks {
		taskState[t.ID] = t
	}

	cells := asSlice(target["cells"])
	count := 0
	failed := false
	for _, item := range cells {
		cell := asMap(item)
		kind := asString(cell["kind"])
		if kind != "sql" && kind != "python" {
			continue
		}
		taskID := asString(cell["id"])
		ts, ok := taskState[taskID]
		if !ok {
			continue
		}
		if failed || (ts.Status != "passed" && ts.Status != "failed") {
			cell["state"] = "never-run"
			cell["executionCount"] = nil
			cell["outputs"] = []any{}
			continue
		}
		count++
		cell["executionCount"] = count
		switch ts.Status {
		case "passed":
			cell["state"] = "done"
			cell["outputs"] = taskOutputsToCellOutputs(ts.Output, ts)
		case "failed":
			cell["state"] = "error"
			cell["outputs"] = []any{map[string]any{
				"type": "result", "glyph": "✕", "text": "error · " + ts.Error,
			}}
			failed = true
		}
	}
	if kernel, ok := target["kernel"].(map[string]any); ok {
		kernel["status"] = "idle"
	}
	target["neverRun"] = false
	target["dirty"] = false

	updated := make([]any, 0, len(asSlice(raw)))
	for _, item := range asSlice(raw) {
		if asString(asMap(item)["id"]) == id {
			updated = append(updated, target)
		} else {
			updated = append(updated, item)
		}
	}
	if err := a.kv.set("notebooks", updated); err != nil {
		return nil, err
	}
	return target, nil
}
