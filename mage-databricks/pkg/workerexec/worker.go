// Package workerexec bridges the Go gateway to the Python task worker
// (pkg/worker/worker.py). Each dispatched task is executed by spawning the
// worker in stdin/stdout batch mode: one JSON dispatch line in, one JSON
// TaskResult line out.
package workerexec

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
)

// Config controls how the Python worker subprocess is launched.
type Config struct {
	// PythonBin is the interpreter (default "python3").
	PythonBin string
	// WorkerModule is the module to run (default "pkg.worker.worker").
	WorkerModule string
	// WorkDir is the repo root used as the subprocess cwd so `pkg` imports
	// resolve. Defaults to the current working directory.
	WorkDir string
	// HandlersModule names a Python module exposing register(worker),
	// exported to the child as MAGE_WORKER_HANDLERS.
	HandlersModule string
	// Timeout bounds a single task execution (default 5m).
	Timeout time.Duration
}

// WorkerExecutor executes gateway TaskRecords through the Python worker.
type WorkerExecutor struct {
	cfg Config
}

// New returns a WorkerExecutor with defaults filled in.
func New(cfg Config) *WorkerExecutor {
	if cfg.PythonBin == "" {
		cfg.PythonBin = "python3"
	}
	if cfg.WorkerModule == "" {
		cfg.WorkerModule = "pkg.worker.worker"
	}
	if cfg.WorkDir == "" {
		cfg.WorkDir, _ = os.Getwd()
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = 5 * time.Minute
	}
	return &WorkerExecutor{cfg: cfg}
}

// taskResult mirrors pkg/worker/worker.py TaskResult.__dict__.
type taskResult struct {
	Status     string `json:"status"`
	PipelineID string `json:"pipeline_id"`
	TaskName   string `json:"task_name"`
	Output     any    `json:"output"`
	Error      string `json:"error"`
}

// Execute runs one task: writes the dispatch payload to the worker's stdin
// and reads the single TaskResult JSON line from stdout.
func (w *WorkerExecutor) Execute(ctx context.Context, rec *gateway.TaskRecord) (any, error) {
	dispatch := map[string]any{
		"pipeline_id": rec.PipelineID,
		"task_name":   rec.TaskName,
		"payload":     rec.Payload,
	}
	line, err := json.Marshal(dispatch)
	if err != nil {
		return nil, fmt.Errorf("marshal dispatch: %w", err)
	}

	cmd := exec.CommandContext(ctx, w.cfg.PythonBin, "-m", w.cfg.WorkerModule)
	cmd.Dir = w.cfg.WorkDir
	if w.cfg.HandlersModule != "" {
		cmd.Env = append(os.Environ(), "MAGE_WORKER_HANDLERS="+w.cfg.HandlersModule)
	}

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	cmd.Stdin = bytes.NewReader(append(line, '\n'))

	// Bound execution even if the caller's ctx has no deadline.
	runCtx, cancel := context.WithTimeout(ctx, w.cfg.Timeout)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- cmd.Run() }()

	select {
	case err := <-done:
		if err != nil {
			return nil, fmt.Errorf("python worker failed: %w: %s", err, tail(stderr.String(), 500))
		}
	case <-runCtx.Done():
		_ = cmd.Process.Kill()
		return nil, fmt.Errorf("python worker timed out after %s", w.cfg.Timeout)
	}

	out := strings.TrimSpace(stdout.String())
	if out == "" {
		return nil, fmt.Errorf("python worker produced no output: %s", tail(stderr.String(), 500))
	}
	// Batch mode emits one result per input line; we send exactly one.
	first, _, _ := strings.Cut(out, "\n")
	var res taskResult
	if err := json.Unmarshal([]byte(first), &res); err != nil {
		return nil, fmt.Errorf("parse worker result: %w (raw: %s)", err, tail(first, 300))
	}
	if res.Status != "completed" {
		return nil, fmt.Errorf("task %s/%s failed: %s", res.PipelineID, res.TaskName, res.Error)
	}
	return res.Output, nil
}

func tail(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return "..." + s[len(s)-n:]
}

// RepoRoot walks up from dir looking for the repo layout (pkg/worker or
// go.mod) so the worker subprocess can resolve `pkg` imports.
func RepoRoot(dir string) string {
	for {
		if _, err := os.Stat(filepath.Join(dir, "pkg", "worker", "worker.py")); err == nil {
			return dir
		}
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}
