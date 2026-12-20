// Package store persists pipelines, runs, dispatched tasks and user tables in
// a single SQLite database.
package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"outpost/backend/internal/model"
)

const schema = `
CREATE TABLE IF NOT EXISTS pipeline_pipelines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  spec_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  status TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'manual',
  payload_json TEXT NOT NULL DEFAULT '{}',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT '',
  finished_at TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  spec_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pipeline_run_tasks (
  run_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  task_id TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  output_json TEXT NOT NULL DEFAULT 'null',
  error TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (run_id, task_id)
);
CREATE TABLE IF NOT EXISTS pipeline_dispatched_tasks (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  task_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT 'null',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  finished_at TEXT NOT NULL DEFAULT ''
);
`

// Store wraps the SQLite database.
type Store struct {
	db   *sql.DB
	path string
}

// Open creates or opens the database and applies the internal schema.
func Open(path string) (*Store, error) {
	if path == "" {
		return nil, fmt.Errorf("database path is required")
	}
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, fmt.Errorf("create db dir: %w", err)
		}
	}
	dsn := path
	if path != ":memory:" {
		dsn = "file:" + path + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)"
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// One connection keeps writes serialized across the API and engine.
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}
	return &Store{db: db, path: path}, nil
}

// Close closes the database.
func (s *Store) Close() error { return s.db.Close() }

// DB exposes the underlying handle for tests and table inspection.
func (s *Store) DB() *sql.DB { return s.db }

// Path returns the database file path.
func (s *Store) Path() string { return s.path }

func now() string { return time.Now().UTC().Format(time.RFC3339Nano) }

// UpsertPipeline inserts or replaces a pipeline, preserving created_at.
func (s *Store) UpsertPipeline(spec model.PipelineSpec) (model.Pipeline, bool, error) {
	encoded, err := json.Marshal(spec)
	if err != nil {
		return model.Pipeline{}, false, err
	}
	ts := now()
	var createdAt string
	var existed bool
	row := s.db.QueryRow(`SELECT created_at FROM pipeline_pipelines WHERE id = ?`, spec.ID)
	switch err := row.Scan(&createdAt); err {
	case nil:
		existed = true
	case sql.ErrNoRows:
		createdAt = ts
		existed = false
	default:
		return model.Pipeline{}, false, err
	}
	if existed {
		_, err = s.db.Exec(`UPDATE pipeline_pipelines SET name = ?, description = ?, spec_json = ?, updated_at = ? WHERE id = ?`,
			spec.Name, spec.Description, string(encoded), ts, spec.ID)
	} else {
		_, err = s.db.Exec(`INSERT INTO pipeline_pipelines (id, name, description, spec_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
			spec.ID, spec.Name, spec.Description, string(encoded), ts, ts)
	}
	if err != nil {
		return model.Pipeline{}, false, err
	}
	return model.Pipeline{PipelineSpec: spec, CreatedAt: createdAt, UpdatedAt: ts}, !existed, nil
}

func scanPipeline(scanner interface{ Scan(...any) error }) (model.Pipeline, error) {
	var p model.Pipeline
	var encoded string
	if err := scanner.Scan(&p.ID, &p.Name, &p.Description, &encoded, &p.CreatedAt, &p.UpdatedAt); err != nil {
		return model.Pipeline{}, err
	}
	if err := json.Unmarshal([]byte(encoded), &p.PipelineSpec); err != nil {
		return model.Pipeline{}, err
	}
	return p, nil
}

// GetPipeline returns one pipeline or sql.ErrNoRows.
func (s *Store) GetPipeline(id string) (model.Pipeline, error) {
	row := s.db.QueryRow(`SELECT id, name, description, spec_json, created_at, updated_at FROM pipeline_pipelines WHERE id = ?`, id)
	return scanPipeline(row)
}

// ListPipelines lists pipelines in created order.
func (s *Store) ListPipelines() ([]model.Pipeline, error) {
	rows, err := s.db.Query(`SELECT id, name, description, spec_json, created_at, updated_at FROM pipeline_pipelines ORDER BY created_at ASC, id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Pipeline{}
	for rows.Next() {
		p, err := scanPipeline(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// DeletePipeline removes a pipeline; returns false when missing.
func (s *Store) DeletePipeline(id string) (bool, error) {
	res, err := s.db.Exec(`DELETE FROM pipeline_pipelines WHERE id = ?`, id)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// CreateRun stores a queued run with a task snapshot in topological order.
func (s *Store) CreateRun(id, pipelineID string, payload map[string]any, spec model.PipelineSpec, order []string) (model.Run, error) {
	if payload == nil {
		payload = map[string]any{}
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return model.Run{}, err
	}
	specJSON, err := json.Marshal(spec)
	if err != nil {
		return model.Run{}, err
	}
	ts := now()
	tx, err := s.db.Begin()
	if err != nil {
		return model.Run{}, err
	}
	if _, err := tx.Exec(`INSERT INTO pipeline_runs (id, pipeline_id, status, trigger, payload_json, error, created_at, started_at, finished_at, duration_ms, spec_json) VALUES (?, ?, 'queued', 'manual', ?, '', ?, '', '', 0, ?)`,
		id, pipelineID, string(payloadJSON), ts, string(specJSON)); err != nil {
		tx.Rollback()
		return model.Run{}, err
	}
	byID := make(map[string]model.TaskSpec, len(spec.Tasks))
	for _, t := range spec.Tasks {
		byID[t.ID] = t
	}
	for i, taskID := range order {
		t := byID[taskID]
		if _, err := tx.Exec(`INSERT INTO pipeline_run_tasks (run_id, seq, task_id, type, status, output_json, error, duration_ms) VALUES (?, ?, ?, ?, 'pending', 'null', '', 0)`,
			id, i, t.ID, t.Type); err != nil {
			tx.Rollback()
			return model.Run{}, err
		}
	}
	if err := tx.Commit(); err != nil {
		return model.Run{}, err
	}
	return s.GetRun(id)
}

func decodeAny(raw string) any {
	var v any
	if raw == "" {
		return nil
	}
	if err := json.Unmarshal([]byte(raw), &v); err != nil {
		return nil
	}
	return v
}

func scanRun(scanner interface{ Scan(...any) error }) (model.Run, error) {
	var r model.Run
	var payloadJSON, specJSON string
	if err := scanner.Scan(&r.ID, &r.PipelineID, &r.Status, &r.Trigger, &payloadJSON, &r.Error, &r.CreatedAt, &r.StartedAt, &r.FinishedAt, &r.DurationMS, &specJSON); err != nil {
		return model.Run{}, err
	}
	if err := json.Unmarshal([]byte(payloadJSON), &r.Payload); err != nil || r.Payload == nil {
		r.Payload = map[string]any{}
	}
	if err := json.Unmarshal([]byte(specJSON), &r.Spec); err != nil {
		return model.Run{}, err
	}
	return r, nil
}

const runColumns = `id, pipeline_id, status, trigger, payload_json, error, created_at, started_at, finished_at, duration_ms, spec_json`

func (s *Store) loadTasks(runID string) ([]model.TaskState, error) {
	rows, err := s.db.Query(`SELECT task_id, type, status, output_json, error, duration_ms FROM pipeline_run_tasks WHERE run_id = ? ORDER BY seq ASC`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.TaskState{}
	for rows.Next() {
		var t model.TaskState
		var outputJSON string
		if err := rows.Scan(&t.ID, &t.Type, &t.Status, &outputJSON, &t.Error, &t.DurationMS); err != nil {
			return nil, err
		}
		t.Output = decodeAny(outputJSON)
		out = append(out, t)
	}
	return out, rows.Err()
}

// GetRun returns one run with its tasks.
func (s *Store) GetRun(id string) (model.Run, error) {
	row := s.db.QueryRow(`SELECT `+runColumns+` FROM pipeline_runs WHERE id = ?`, id)
	r, err := scanRun(row)
	if err != nil {
		return model.Run{}, err
	}
	tasks, err := s.loadTasks(id)
	if err != nil {
		return model.Run{}, err
	}
	r.Tasks = tasks
	return r, nil
}

// ListRuns returns the newest runs first.
func (s *Store) ListRuns(limit int) ([]model.Run, error) {
	if limit <= 0 {
		limit = 20
	}
	rows, err := s.db.Query(`SELECT `+runColumns+` FROM pipeline_runs ORDER BY created_at DESC, rowid DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	out := []model.Run{}
	for rows.Next() {
		r, err := scanRun(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	for i := range out {
		tasks, err := s.loadTasks(out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].Tasks = tasks
	}
	return out, nil
}

// StartRun marks a queued run as running.
func (s *Store) StartRun(id string) error {
	_, err := s.db.Exec(`UPDATE pipeline_runs SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'`, now(), id)
	return err
}

// FinishRun records the final run status and duration.
func (s *Store) FinishRun(id, status, errMsg string, durationMS int64) error {
	_, err := s.db.Exec(`UPDATE pipeline_runs SET status = ?, error = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
		status, errMsg, now(), durationMS, id)
	return err
}

// SetRunStatus updates only the status (used by cancellation).
func (s *Store) SetRunStatus(id, status, errMsg string, durationMS int64) error {
	_, err := s.db.Exec(`UPDATE pipeline_runs SET status = ?, error = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
		status, errMsg, now(), durationMS, id)
	return err
}

// RunStatus returns the current run status or sql.ErrNoRows.
func (s *Store) RunStatus(id string) (string, error) {
	var status string
	err := s.db.QueryRow(`SELECT status FROM pipeline_runs WHERE id = ?`, id).Scan(&status)
	return status, err
}

// CancelRun sets a queued/running run to cancelled. It returns (cancelled,
// found): not found means sql.ErrNoRows is returned separately.
func (s *Store) CancelRun(id string) (bool, error) {
	var status string
	err := s.db.QueryRow(`SELECT status FROM pipeline_runs WHERE id = ?`, id).Scan(&status)
	if err != nil {
		return false, err
	}
	if status != "queued" && status != "running" {
		return false, nil
	}
	if _, err := s.db.Exec(`UPDATE pipeline_runs SET status = 'cancelled', finished_at = ? WHERE id = ?`, now(), id); err != nil {
		return false, err
	}
	return true, nil
}

// UpdateTask records a task state transition.
func (s *Store) UpdateTask(runID, taskID, status string, output any, errMsg string, durationMS int64) error {
	encoded := "null"
	if output != nil {
		b, err := json.Marshal(output)
		if err != nil {
			return err
		}
		encoded = string(b)
	}
	_, err := s.db.Exec(`UPDATE pipeline_run_tasks SET status = ?, output_json = ?, error = ?, duration_ms = ? WHERE run_id = ? AND task_id = ?`,
		status, encoded, errMsg, durationMS, runID, taskID)
	return err
}

// RecoverIncompleteRuns resets queued/running runs so they can be re-executed.
func (s *Store) RecoverIncompleteRuns() ([]string, error) {
	rows, err := s.db.Query(`SELECT id FROM pipeline_runs WHERE status IN ('queued', 'running') ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	for _, id := range ids {
		tx, err := s.db.Begin()
		if err != nil {
			return nil, err
		}
		if _, err := tx.Exec(`UPDATE pipeline_runs SET status = 'queued', error = '', started_at = '', finished_at = '', duration_ms = 0 WHERE id = ?`, id); err != nil {
			tx.Rollback()
			return nil, err
		}
		if _, err := tx.Exec(`UPDATE pipeline_run_tasks SET status = 'pending', output_json = 'null', error = '', duration_ms = 0 WHERE run_id = ? AND status != 'passed'`, id); err != nil {
			tx.Rollback()
			return nil, err
		}
		if err := tx.Commit(); err != nil {
			return nil, err
		}
	}
	return ids, nil
}

// ListTables returns user tables sorted by name.
func (s *Store) ListTables() ([]model.TableInfo, error) {
	rows, err := s.db.Query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'pipeline_%' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC`)
	if err != nil {
		return nil, err
	}
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			rows.Close()
			return nil, err
		}
		names = append(names, name)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	out := make([]model.TableInfo, 0, len(names))
	for _, name := range names {
		var count int64
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM ` + quoteIdent(name)).Scan(&count); err != nil {
			return nil, err
		}
		out = append(out, model.TableInfo{Name: name, Rows: count})
	}
	return out, nil
}

func quoteIdent(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}

func normalizeValue(v any) any {
	switch x := v.(type) {
	case []byte:
		return string(x)
	case time.Time:
		return x.UTC().Format(time.RFC3339Nano)
	default:
		return x
	}
}

// PreviewTable returns schema and up to 100 rows for one user table.
func (s *Store) PreviewTable(name string) (model.TablePreview, error) {
	if name == "" {
		return model.TablePreview{}, sql.ErrNoRows
	}
	var exists string
	err := s.db.QueryRow(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, name).Scan(&exists)
	if err != nil {
		return model.TablePreview{}, err
	}
	var rowCount int64
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM ` + quoteIdent(name)).Scan(&rowCount); err != nil {
		return model.TablePreview{}, err
	}
	rows, err := s.db.Query(`SELECT * FROM ` + quoteIdent(name) + ` LIMIT 100`)
	if err != nil {
		return model.TablePreview{}, err
	}
	defer rows.Close()
	colNames, err := rows.Columns()
	if err != nil {
		return model.TablePreview{}, err
	}
	colTypes, err := rows.ColumnTypes()
	if err != nil {
		return model.TablePreview{}, err
	}
	columns := make([]model.TableColumn, len(colNames))
	for i, c := range colNames {
		typ := colTypes[i].DatabaseTypeName()
		if typ == "" {
			typ = "TEXT"
		}
		columns[i] = model.TableColumn{Name: c, Type: typ}
	}
	outRows := [][]any{}
	vals := make([]any, len(colNames))
	ptrs := make([]any, len(colNames))
	for i := range vals {
		ptrs[i] = &vals[i]
	}
	for rows.Next() {
		if err := rows.Scan(ptrs...); err != nil {
			return model.TablePreview{}, err
		}
		row := make([]any, len(colNames))
		for i, v := range vals {
			row[i] = normalizeValue(v)
		}
		outRows = append(outRows, row)
	}
	if err := rows.Err(); err != nil {
		return model.TablePreview{}, err
	}
	return model.TablePreview{Name: name, Columns: columns, Rows: outRows, RowCount: rowCount}, nil
}

// CreateDispatchedTask stores a new queued dispatched task.
func (s *Store) CreateDispatchedTask(id, pipelineID, taskName string, payload map[string]any) (model.DispatchedTask, error) {
	if payload == nil {
		payload = map[string]any{}
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return model.DispatchedTask{}, err
	}
	ts := now()
	_, err = s.db.Exec(`INSERT INTO pipeline_dispatched_tasks (id, pipeline_id, task_name, status, payload_json, output_json, error, created_at, finished_at) VALUES (?, ?, ?, 'queued', ?, 'null', '', ?, '')`,
		id, pipelineID, taskName, string(payloadJSON), ts)
	if err != nil {
		return model.DispatchedTask{}, err
	}
	return s.GetDispatchedTask(id)
}

// GetDispatchedTask returns one dispatched task.
func (s *Store) GetDispatchedTask(id string) (model.DispatchedTask, error) {
	var t model.DispatchedTask
	var payloadJSON, outputJSON string
	err := s.db.QueryRow(`SELECT id, pipeline_id, task_name, status, payload_json, output_json, error, created_at, finished_at FROM pipeline_dispatched_tasks WHERE id = ?`, id).
		Scan(&t.ID, &t.PipelineID, &t.TaskName, &t.Status, &payloadJSON, &outputJSON, &t.Error, &t.CreatedAt, &t.FinishedAt)
	if err != nil {
		return model.DispatchedTask{}, err
	}
	_ = json.Unmarshal([]byte(payloadJSON), &t.Payload)
	if t.Payload == nil {
		t.Payload = map[string]any{}
	}
	t.Output = decodeAny(outputJSON)
	return t, nil
}

// UpdateDispatchedTask records a dispatched task transition.
func (s *Store) UpdateDispatchedTask(id, status string, output any, errMsg string) error {
	encoded := "null"
	if output != nil {
		b, err := json.Marshal(output)
		if err != nil {
			return err
		}
		encoded = string(b)
	}
	finished := ""
	if status == "passed" || status == "failed" || status == "cancelled" {
		finished = now()
	}
	_, err := s.db.Exec(`UPDATE pipeline_dispatched_tasks SET status = ?, output_json = ?, error = ?, finished_at = ? WHERE id = ?`,
		status, encoded, errMsg, finished, id)
	return err
}

// CancelDispatchedTask marks a queued/running task cancelled. The second
// return value is false when the task is already terminal.
func (s *Store) CancelDispatchedTask(id string) (bool, error) {
	var status string
	if err := s.db.QueryRow(`SELECT status FROM pipeline_dispatched_tasks WHERE id = ?`, id).Scan(&status); err != nil {
		return false, err
	}
	if status != "queued" && status != "running" {
		return false, nil
	}
	if _, err := s.db.Exec(`UPDATE pipeline_dispatched_tasks SET status = 'cancelled', finished_at = ? WHERE id = ?`, now(), id); err != nil {
		return false, err
	}
	return true, nil
}
