package workerexec

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
)

func repoRoot(t *testing.T) string {
	t.Helper()
	// Tests run with cwd = package dir; walk up to repo root.
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	root := RepoRoot(dir)
	if root == "" {
		t.Skip("repo root not found")
	}
	return root
}

func TestWorkerExecutor_ExecutesPythonTask(t *testing.T) {
	root := repoRoot(t)
	w := New(Config{
		PythonBin:      "python3",
		WorkDir:        root,
		HandlersModule: "examples.python_pipeline.handlers",
		Timeout:        30 * time.Second,
	})
	rec := &gateway.TaskRecord{
		ID:         "t1",
		PipelineID: "test",
		TaskName:   "fetch_chapters",
		Payload:    map[string]any{"source": "unit", "limit": 2},
	}
	out, err := w.Execute(context.Background(), rec)
	if err != nil {
		t.Fatalf("execute failed: %v", err)
	}
	m, ok := out.(map[string]interface{})
	if !ok {
		t.Fatalf("unexpected output type %T: %v", out, out)
	}
	chapters, ok := m["chapters"].([]interface{})
	if !ok || len(chapters) != 2 {
		t.Errorf("expected 2 chapters, got %v", m)
	}
}

func TestWorkerExecutor_UnknownHandlerFails(t *testing.T) {
	root := repoRoot(t)
	w := New(Config{WorkDir: root, Timeout: 30 * time.Second})
	rec := &gateway.TaskRecord{
		PipelineID: "p",
		TaskName:   "no_such_handler",
		Payload:    map[string]any{},
	}
	if _, err := w.Execute(context.Background(), rec); err == nil {
		t.Error("expected failure for unregistered handler")
	}
}

func TestRepoRoot(t *testing.T) {
	root := repoRoot(t)
	if filepath.Base(root) != "mage-databricks" {
		t.Logf("repo root: %s", root)
	}
}
