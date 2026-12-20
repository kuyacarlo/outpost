package consoleapi

// Bridge between the console-facing /api/* contract and the real pipeline
// engine + store. Fixture pipelines stay as console documents; when one is
// run, its SQL cells are translated into an engine pipeline spec and executed
// for real. Engine-native pipelines (created via /api/v1) are listed and run
// directly.

import (
	"crypto/rand"
	"database/sql"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"outpost/backend/internal/dag"
	"outpost/backend/internal/model"
)

var (
	refCallRE   = regexp.MustCompile(`ref\(\s*['"]([^'"]+)['"]\s*\)`)
	tryCastRE   = regexp.MustCompile(`(?i)try_cast\(([^()]+?)\s+as\s+\w+\)`)
	blockNameRE = regexp.MustCompile(`(?m)--\s*block\s+([A-Za-z0-9_.]+)`)
	testAnnoRE  = regexp.MustCompile(`(?m)@test\s+([^\n·]+)`)
)

// untranslatableError marks fixture pipelines that use notebook APIs the
// engine cannot execute (outpost.*, polars, arbitrary imports).
type untranslatableError struct{ reason string }

func (e *untranslatableError) Error() string { return e.reason }

func newRunID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return "run-" + hex.EncodeToString(b[:])
}

// ---------- demo source data ----------

// seedDemoData creates small deterministic source tables so translated
// fixture pipelines have real rows to chew on. Idempotent: only fills empty
// tables.
func (a *API) seedDemoData() {
	db := a.st.DB()
	ddl := []string{
		`CREATE TABLE IF NOT EXISTS weather_logger (day TEXT, temp_c REAL, rain_mm REAL, wind_kph REAL)`,
		`CREATE TABLE IF NOT EXISTS crop_survey_forms (plot_id TEXT, crop TEXT, yield_kg REAL, survey_week INTEGER, consent TEXT, submitted_at TEXT)`,
		`CREATE TABLE IF NOT EXISTS soil_samples (id INTEGER, plot_id TEXT, ph REAL, note TEXT)`,
		`CREATE TABLE IF NOT EXISTS community_maps (place TEXT, kind TEXT, note TEXT)`,
		`CREATE TABLE IF NOT EXISTS weather_stations (station_id TEXT, name TEXT, lat REAL, lon REAL)`,
	}
	for _, q := range ddl {
		if _, err := db.Exec(q); err != nil {
			return
		}
	}
	// Older demo DBs predate submitted_at; add it when missing.
	_, _ = db.Exec(`ALTER TABLE crop_survey_forms ADD COLUMN submitted_at TEXT`)
	_, _ = db.Exec(`UPDATE crop_survey_forms SET submitted_at = '2026-11-20' WHERE submitted_at IS NULL`)
	seedIfEmpty(db, "weather_logger", func(ins func(...any)) {
		base := time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC)
		for i := 0; i < 120; i++ {
			d := base.AddDate(0, 0, i)
			wave := float64((i*37)%14-7) / 10
			ins(d.Format("2006-01-02"), 24+wave, float64((i*53)%30)/10, float64((i*29)%40+5))
		}
	})
	crops := []string{"potato", "cabbage", "carrot", "lettuce", "bean"}
	seedIfEmpty(db, "crop_survey_forms", func(ins func(...any)) {
		for i := 0; i < 60; i++ {
			ins(fmt.Sprintf("P-%04d", 100+i), crops[i%len(crops)],
				float64(150+(i*97)%450)+float64(i%7)*12.5,
				(i%12)+1, map[bool]string{true: "yes", false: "no"}[i%9 != 0],
				fmt.Sprintf("2026-11-%02d", 10+i%20))
		}
	})
	seedIfEmpty(db, "soil_samples", func(ins func(...any)) {
		for i := 0; i < 20; i++ {
			ins(i+1, fmt.Sprintf("P-%04d", 100+i*3), 5.5+float64(i%8)/10, "composite sample")
		}
	})
	seedIfEmpty(db, "community_maps", func(ins func(...any)) {
		for i, p := range []string{"barangay-a", "barangay-b", "barangay-c", "sitio-1"} {
			ins(p, "boundary", fmt.Sprintf("hand-drawn map %d", i+1))
		}
	})
	seedIfEmpty(db, "weather_stations", func(ins func(...any)) {
		for i, n := range []string{"ridge", "valley", "coast"} {
			ins(fmt.Sprintf("ws-%d", i+1), n, 14.5+float64(i), 121.0+float64(i))
		}
	})
}

func seedIfEmpty(db *sql.DB, table string, fill func(ins func(...any))) {
	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM "` + table + `"`).Scan(&n); err != nil || n > 0 {
		return
	}
	tx, err := db.Begin()
	if err != nil {
		return
	}
	defer tx.Rollback()
	ins := func(args ...any) {
		cols := len(args)
		placeholders := strings.TrimSuffix(strings.Repeat("?,", cols), ",")
		q := `INSERT INTO "` + table + `" VALUES (` + placeholders + `)`
		if _, err := tx.Exec(q, args...); err != nil {
			// Row shape mismatch: skip silently; table stays empty and a later
			// boot retries.
		}
	}
	fill(ins)
	_ = tx.Commit()
}

// ---------- engine lookups ----------

func (a *API) engineLastRun(pipelineID string) (model.Run, bool) {
	if a.st == nil {
		return model.Run{}, false
	}
	runs, err := a.st.ListRuns(50)
	if err != nil {
		return model.Run{}, false
	}
	for _, r := range runs {
		if r.PipelineID == pipelineID {
			return r, true
		}
	}
	return model.Run{}, false
}

func (a *API) engineLastRunMap(pipelineID string) map[string]any {
	run, ok := a.engineLastRun(pipelineID)
	if !ok {
		return nil
	}
	return map[string]any{
		"status":     consoleStatus(run.Status),
		"startedAt":  run.StartedAt,
		"durationMs": run.DurationMS,
		"snapshot":   a.runSnapshot(pipelineID),
	}
}

// runSnapshot approximates the table-snapshot counter with the number of
// completed runs for the pipeline.
func (a *API) runSnapshot(pipelineID string) int {
	runs, err := a.st.ListRuns(50)
	if err != nil {
		return 0
	}
	n := 0
	for _, r := range runs {
		if r.PipelineID == pipelineID && r.Status == "passed" {
			n++
		}
	}
	return n
}

func consoleStatus(s string) string {
	switch s {
	case "passed", "failed":
		return s
	case "cancelled":
		return "failed"
	default:
		return "running"
	}
}

// ---------- console pipeline shapes ----------

func cellsFromSpec(spec model.PipelineSpec, run model.Run, hasRun bool) []any {
	taskState := map[string]model.TaskState{}
	if hasRun {
		for _, t := range run.Tasks {
			taskState[t.ID] = t
		}
	}
	cells := []any{
		map[string]any{
			"id":             "md-intro",
			"kind":           "markdown",
			"label":          "markdown",
			"source":         "",
			"executionCount": nil,
			"state":          "done",
			"heading":        spec.Name,
			"body":           spec.Description,
			"outputs":        []any{},
		},
	}
	for i, t := range spec.Tasks {
		kind := "python"
		if t.Type == "sql" {
			kind = "sql"
		}
		source := t.Query
		if t.Type == "python" {
			source = t.Code
		}
		if t.Type == "handler" {
			source = "handler: " + t.Handler
		}
		cell := map[string]any{
			"id":             "cell-" + t.ID,
			"kind":           kind,
			"label":          t.Type,
			"source":         source,
			"executionCount": nil,
			"state":          "done",
			"outputs":        []any{},
		}
		if ts, ok := taskState[t.ID]; ok && hasRun {
			cell["executionCount"] = i + 1
			cell["state"] = "done"
			status := ts.Status
			if status == "failed" {
				cell["state"] = "error"
			}
			text := status
			if ts.DurationMS > 0 {
				text += fmt.Sprintf(" · %dms", ts.DurationMS)
			}
			if m, ok := ts.Output.(map[string]any); ok {
				if tests, ok := m["tests"].([]any); ok && len(tests) > 0 {
					passed := 0
					for _, tv := range tests {
						if tm, ok2 := tv.(map[string]any); ok2 && tm["status"] == "passed" {
							passed++
						}
					}
					text += fmt.Sprintf(" · %d/%d tests passed", passed, len(tests))
				}
			}
			if ts.Error != "" {
				text += " · " + ts.Error
			}
			cell["outputs"] = []any{map[string]any{"type": "result", "glyph": "✓", "text": text}}
		}
		cells = append(cells, cell)
	}
	return cells
}

func (a *API) consolePipelineFromEngine(p model.Pipeline) map[string]any {
	run, hasRun := a.engineLastRun(p.ID)
	lastRun := map[string]any(nil)
	if hasRun {
		lastRun = map[string]any{
			"status":     consoleStatus(run.Status),
			"startedAt":  run.StartedAt,
			"durationMs": run.DurationMS,
			"snapshot":   a.runSnapshot(p.ID),
		}
	}
	return map[string]any{
		"id":          p.ID,
		"name":        p.Name,
		"path":        "engine://" + p.ID,
		"description": p.Description,
		"schedule":    "",
		"lastRun":     lastRun,
		"tests":       []any{},
		"lineage":     map[string]any{"nodes": []any{}, "edges": []any{}},
		"cells":       cellsFromSpec(p.PipelineSpec, run, hasRun),
		"engine":      true,
	}
}

// ---------- fixture → engine spec translation ----------

var aggFuncRE = regexp.MustCompile(`(?i)\b(avg|sum|min|max|count|total)\s*\(`)

// expandGroupByAll rewrites `GROUP BY ALL` (DuckDB/Postgres syntax SQLite
// lacks) into the select list's non-aggregated column references.
func expandGroupByAll(src string) string {
	if !regexp.MustCompile(`(?i)\bgroup\s+by\s+all\b`).MatchString(src) {
		return src
	}
	selectMatch := regexp.MustCompile(`(?is)\bselect\b(.*?)\bfrom\b`).FindStringSubmatch(src)
	if selectMatch == nil {
		return src
	}
	var cols []string
	for _, item := range splitTopLevel(selectMatch[1]) {
		item = strings.TrimSpace(item)
		if item == "" || item == "*" || aggFuncRE.MatchString(item) {
			continue
		}
		if idx := strings.LastIndex(item, " as "); idx >= 0 {
			item = strings.TrimSpace(item[:idx])
		}
		cols = append(cols, item)
	}
	if len(cols) == 0 {
		return src
	}
	return regexp.MustCompile(`(?i)\bgroup\s+by\s+all\b`).ReplaceAllString(src, "GROUP BY "+strings.Join(cols, ", "))
}

// splitTopLevel splits a select list on commas not inside parens.
func splitTopLevel(s string) []string {
	var out []string
	depth := 0
	start := 0
	for i, c := range s {
		switch c {
		case '(':
			depth++
		case ')':
			depth--
		case ',':
			if depth == 0 {
				out = append(out, s[start:i])
				start = i + 1
			}
		}
	}
	out = append(out, s[start:])
	return out
}

func translateSQL(src string) string {
	out := refCallRE.ReplaceAllString(src, `"$1"`)
	out = expandGroupByAll(out)
	out = tryCastRE.ReplaceAllStringFunc(out, func(m string) string {
		parts := tryCastRE.FindStringSubmatch(m)
		if len(parts) < 2 {
			return m
		}
		return "CAST(" + strings.TrimSpace(parts[1]) + " AS REAL)"
	})
	return out
}

func blockOutputName(src string) string {
	m := blockNameRE.FindStringSubmatch(src)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}

// cellTests extracts `@test <assertion>` annotations from a cell's comments.
func cellTests(src string) []string {
	var out []string
	for _, m := range testAnnoRE.FindAllStringSubmatch(src, -1) {
		if t := strings.TrimSpace(m[1]); t != "" {
			out = append(out, t)
		}
	}
	return out
}

// specFromFixturePipeline converts a console pipeline document's code cells
// into an engine DAG spec. Returns *untranslatableError when cells use APIs
// the engine doesn't provide.
func specFromFixturePipeline(p map[string]any) (model.PipelineSpec, error) {
	cells := asSlice(p["cells"])
	spec := model.PipelineSpec{
		ID:          asString(p["id"]),
		Name:        asString(p["name"]),
		Description: asString(p["description"]),
	}
	prev := ""
	for i, item := range cells {
		cell := asMap(item)
		kind := asString(cell["kind"])
		if kind == "markdown" {
			continue
		}
		id := asString(cell["id"])
		if id == "" {
			id = "cell-" + strconv.Itoa(i+1)
		}
		var task model.TaskSpec
		switch kind {
		case "sql":
			src := asString(cell["source"])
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
		case "python":
			src := asString(cell["source"])
			task = model.TaskSpec{ID: id, Type: "python", Code: src}
		default:
			return spec, &untranslatableError{reason: "unsupported cell kind: " + kind}
		}
		if prev != "" {
			task.DependsOn = []string{prev}
		}
		spec.Tasks = append(spec.Tasks, task)
		prev = id
	}
	if len(spec.Tasks) == 0 {
		return spec, &untranslatableError{reason: "pipeline has no executable cells"}
	}
	return spec, nil
}

// ---------- run execution ----------

// startConsoleRun executes a pipeline for real: upserts the spec, creates a
// run, starts the engine, and watches completion to update console state.
func (a *API) startConsoleRun(pipelineID string, spec model.PipelineSpec) (string, error) {
	if a.st == nil || a.eng == nil {
		return "", errors.New("engine unavailable")
	}
	if _, _, err := a.st.UpsertPipeline(spec); err != nil {
		return "", err
	}
	order, err := dag.Order(spec)
	if err != nil {
		return "", err
	}
	runID := newRunID()
	if _, err := a.st.CreateRun(runID, pipelineID, map[string]any{}, spec, order); err != nil {
		return "", err
	}
	a.eng.StartRun(runID)
	go a.watchRun(runID, pipelineID)
	return runID, nil
}

func (a *API) watchRun(runID, pipelineID string) {
	deadline := time.Now().Add(15 * time.Minute)
	var run model.Run
	for time.Now().Before(deadline) {
		time.Sleep(300 * time.Millisecond)
		r, err := a.st.GetRun(runID)
		if err != nil {
			return
		}
		run = r
		if run.Status == "passed" || run.Status == "failed" || run.Status == "cancelled" {
			break
		}
	}
	status := consoleStatus(run.Status)
	startedAt := run.StartedAt
	if startedAt == "" {
		startedAt = a.nowIso()
	}
	snapshot := a.runSnapshot(pipelineID)

	// Update the fixture pipeline's lastRun if one exists under this id.
	if raw, err := a.kv.get("pipelines", []any{}); err == nil {
		pipelines := asSlice(raw)
		for _, item := range pipelines {
			p := asMap(item)
			if asString(p["id"]) == pipelineID {
				p["lastRun"] = map[string]any{
					"status":     status,
					"startedAt":  startedAt,
					"durationMs": run.DurationMS,
					"snapshot":   snapshot,
				}
				_ = a.kv.set("pipelines", pipelines)
				break
			}
		}
	}
	rawRuns, err := a.kv.get("runs", []any{})
	if err != nil {
		return
	}
	runEntry := map[string]any{
		"id":         runID,
		"pipeline":   pipelineID,
		"trigger":    "manual",
		"startedAt":  startedAt,
		"durationMs": run.DurationMS,
		"status":     status,
		"snapshot":   snapshot,
	}
	runs := append([]any{runEntry}, asSlice(rawRuns)...)
	_ = a.kv.set("runs", runs)
}

// engineRunJSON maps an engine run to the console run-status shape the
// frontend polls.
func engineRunJSON(run model.Run) map[string]any {
	tasks := make([]any, 0, len(run.Tasks))
	for _, t := range run.Tasks {
		tasks = append(tasks, map[string]any{
			"id":         t.ID,
			"type":       t.Type,
			"status":     t.Status,
			"output":     t.Output,
			"error":      t.Error,
			"durationMs": t.DurationMS,
		})
	}
	return map[string]any{
		"id":         run.ID,
		"pipeline":   run.PipelineID,
		"status":     consoleStatus(run.Status),
		"rawStatus":  run.Status,
		"trigger":    run.Trigger,
		"error":      run.Error,
		"startedAt":  run.StartedAt,
		"finishedAt": run.FinishedAt,
		"durationMs": run.DurationMS,
		"tasks":      tasks,
	}
}

// ---------- engine tables ----------

// splitEngineTable maps an engine table name to (namespace, leaf). Dotted
// names keep their prefix; flat names land in "engine".
func splitEngineTable(name string) (ns, leaf string) {
	if i := strings.LastIndex(name, "."); i > 0 {
		return name[:i], name[i+1:]
	}
	return "engine", name
}

func (a *API) engineTableNames() []string {
	if a.st == nil {
		return nil
	}
	tables, err := a.st.ListTables()
	if err != nil {
		return nil
	}
	out := make([]string, 0, len(tables))
	for _, t := range tables {
		if t.Name == "console_kv" {
			continue
		}
		out = append(out, t.Name)
	}
	return out
}

func (a *API) engineTableDetail(engineName string) (map[string]any, error) {
	prev, err := a.st.PreviewTable(engineName)
	if err != nil {
		return nil, err
	}
	ns, leaf := splitEngineTable(engineName)
	cols := make([]string, 0, len(prev.Columns))
	schema := make([]any, 0, len(prev.Columns))
	for _, c := range prev.Columns {
		cols = append(cols, c.Name)
		typ := c.Type
		if typ == "" {
			typ = "TEXT"
		}
		schema = append(schema, map[string]any{
			"name":   c.Name,
			"type":   strings.ToUpper(typ),
			"tests":  []any{},
			"from":   "engine",
		})
	}
	return map[string]any{
		"fqName":          engineName,
		"namespace":       ns,
		"name":            leaf,
		"format":          "sqlite",
		"rowCount":        prev.RowCount,
		"currentSnapshot": 0,
		"tags":            []any{"engine"},
		"schema":          schema,
		"preview": map[string]any{
			"columns": cols,
			"rows":    prev.Rows,
		},
		"snapshots": []any{},
		"lineage":   map[string]any{"nodes": []any{}, "edges": []any{}},
	}, nil
}

// exportEngineTableCSV writes a full CSV dump under <dataDir>/exports/.
func (a *API) exportEngineTableCSV(engineName, dataDir string) (string, error) {
	if a.st == nil {
		return "", errors.New("engine unavailable")
	}
	var exists string
	if err := a.st.DB().QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, engineName).Scan(&exists); err != nil {
		return "", err
	}
	safe := strings.NewReplacer("/", "_", "\\", "_", `"`, "_").Replace(engineName)
	dir := filepath.Join(dataDir, "exports")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, safe+".csv")
	f, err := os.Create(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	rows, err := a.st.DB().Query(`SELECT * FROM "` + strings.ReplaceAll(engineName, `"`, `""`) + `"`)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	w := csv.NewWriter(f)
	cols, err := rows.Columns()
	if err != nil {
		return "", err
	}
	if err := w.Write(cols); err != nil {
		return "", err
	}
	vals := make([]any, len(cols))
	ptrs := make([]any, len(cols))
	for i := range vals {
		ptrs[i] = &vals[i]
	}
	for rows.Next() {
		if err := rows.Scan(ptrs...); err != nil {
			return "", err
		}
		rec := make([]string, len(cols))
		for i, v := range vals {
			rec[i] = fmt.Sprint(v)
		}
		if err := w.Write(rec); err != nil {
			return "", err
		}
	}
	w.Flush()
	return "exports/" + safe + ".csv", rows.Err()
}
