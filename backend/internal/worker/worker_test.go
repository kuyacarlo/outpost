package worker

import (
	"context"
	"path/filepath"
	"strings"
	"testing"

	"outpost/backend/internal/model"
)

func testConfig(t *testing.T) Config {
	t.Helper()
	script, err := filepath.Abs("../../engine/worker.py")
	if err != nil {
		t.Fatal(err)
	}
	return Config{
		Python:   "python3",
		Script:   script,
		DataDir:  t.TempDir(),
		DBPath:   filepath.Join(t.TempDir(), "test.db"),
		Handlers: "examples.handlers",
	}
}

func TestWorkerSQLQuery(t *testing.T) {
	cfg := testConfig(t)
	out, err := Run(context.Background(), cfg, Request{
		Type: "sql",
		Task: model.TaskSpec{ID: "q", Type: "sql", Query: "SELECT 1 AS n"},
	})
	if err != nil {
		t.Fatal(err)
	}
	m := out.(map[string]any)
	if m["type"] != "table" || m["row_count"].(float64) != 1 {
		t.Fatalf("unexpected output: %v", m)
	}
}

func TestWorkerSQLOutputTable(t *testing.T) {
	cfg := testConfig(t)
	_, err := Run(context.Background(), cfg, Request{
		Type: "sql",
		Task: model.TaskSpec{ID: "seed", Type: "sql", Query: "CREATE TABLE raw (v INTEGER); INSERT INTO raw VALUES (2), (3);"},
	})
	if err != nil {
		t.Fatal(err)
	}
	out, err := Run(context.Background(), cfg, Request{
		Type: "sql",
		Task: model.TaskSpec{ID: "agg", Type: "sql", Query: "SELECT SUM(v) AS total FROM raw", OutputTable: "totals"},
	})
	if err != nil {
		t.Fatal(err)
	}
	m := out.(map[string]any)
	rows := m["rows"].([]any)
	if rows[0].([]any)[0].(float64) != 5 {
		t.Fatalf("unexpected rows: %v", rows)
	}
}

func TestWorkerPythonResult(t *testing.T) {
	cfg := testConfig(t)
	out, err := Run(context.Background(), cfg, Request{
		Type: "python",
		Task: model.TaskSpec{ID: "p", Type: "python", Code: "result = {'answer': 42}"},
	})
	if err != nil {
		t.Fatal(err)
	}
	m := out.(map[string]any)
	if m["answer"].(float64) != 42 {
		t.Fatalf("unexpected output: %v", m)
	}
}

func TestWorkerPythonStdout(t *testing.T) {
	cfg := testConfig(t)
	out, err := Run(context.Background(), cfg, Request{
		Type: "python",
		Task: model.TaskSpec{ID: "p", Type: "python", Code: "print('hello')"},
	})
	if err != nil {
		t.Fatal(err)
	}
	m := out.(map[string]any)
	if m["stdout"] != "hello\n" {
		t.Fatalf("unexpected output: %v", m)
	}
}

func TestWorkerPythonFailure(t *testing.T) {
	cfg := testConfig(t)
	_, err := Run(context.Background(), cfg, Request{
		Type: "python",
		Task: model.TaskSpec{ID: "p", Type: "python", Code: "raise RuntimeError('kaboom')"},
	})
	if err == nil || !strings.Contains(err.Error(), "kaboom") {
		t.Fatalf("expected kaboom, got %v", err)
	}
}

func TestWorkerHandler(t *testing.T) {
	cfg := testConfig(t)
	cfg.WorkingDir, _ = filepath.Abs("../..")
	out, err := Run(context.Background(), cfg, Request{
		Type:    "handler",
		Task:    model.TaskSpec{ID: "h", Type: "handler", Handler: "echo"},
		Payload: map[string]any{"n": 3},
	})
	if err != nil {
		t.Fatal(err)
	}
	m := out.(map[string]any)
	echo := m["echo"].(map[string]any)
	if echo["n"].(float64) != 3 {
		t.Fatalf("unexpected output: %v", m)
	}
}

func TestWorkerUnknownType(t *testing.T) {
	cfg := testConfig(t)
	_, err := Run(context.Background(), cfg, Request{Type: "nope", Task: model.TaskSpec{ID: "x", Type: "nope"}})
	if err == nil || !strings.Contains(err.Error(), "unknown task type") {
		t.Fatalf("expected unknown type error, got %v", err)
	}
}

func TestWorkerMissingScript(t *testing.T) {
	cfg := testConfig(t)
	cfg.Script = filepath.Join(t.TempDir(), "missing.py")
	_, err := Run(context.Background(), cfg, Request{Type: "sql", Task: model.TaskSpec{ID: "q", Type: "sql", Query: "SELECT 1"}})
	if err == nil {
		t.Fatal("expected error for missing worker script")
	}
}
