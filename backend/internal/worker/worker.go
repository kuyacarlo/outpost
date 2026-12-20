// Package worker bridges Go task execution to the Python stdlib worker.
package worker

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"

	"outpost/backend/internal/model"
)

// Config locates the Python interpreter and worker script.
type Config struct {
	Python     string
	Script     string
	Handlers   string
	DataDir    string
	DBPath     string
	WorkingDir string
}

// Request is the single JSON object written to the worker's stdin.
type Request struct {
	Type     string         `json:"type"`
	Task     model.TaskSpec `json:"task"`
	DBPath   string         `json:"db_path"`
	DataDir  string         `json:"data_dir"`
	Handlers string         `json:"handlers,omitempty"`
	Payload  map[string]any `json:"payload"`
	Inputs   map[string]any `json:"inputs"`
}

// Response is the single JSON object the worker writes to stdout.
type Response struct {
	OK     bool   `json:"ok"`
	Output any    `json:"output"`
	Error  string `json:"error"`
}

// Run invokes the Python worker for one task and returns its JSON output.
func Run(ctx context.Context, cfg Config, req Request) (any, error) {
	if cfg.Python == "" {
		cfg.Python = "python3"
	}
	if cfg.Script == "" {
		cfg.Script = "./engine/worker.py"
	}
	if req.Payload == nil {
		req.Payload = map[string]any{}
	}
	if req.Inputs == nil {
		req.Inputs = map[string]any{}
	}
	req.DBPath = cfg.DBPath
	req.DataDir = cfg.DataDir
	req.Handlers = cfg.Handlers
	body, err := json.Marshal(req)
	if err != nil {
		return nil, fmt.Errorf("encode worker request: %w", err)
	}
	cmd := exec.CommandContext(ctx, cfg.Python, cfg.Script)
	if cfg.WorkingDir != "" {
		cmd.Dir = cfg.WorkingDir
	}
	cmd.Stdin = bytes.NewReader(body)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	runErr := cmd.Run()
	if runErr != nil {
		msg := stderr.String()
		if msg == "" {
			msg = stdout.String()
		}
		if msg == "" {
			msg = runErr.Error()
		}
		return nil, fmt.Errorf("worker failed: %s", trim(msg))
	}
	var resp Response
	if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &resp); err != nil {
		return nil, fmt.Errorf("decode worker response: %v (stdout=%q stderr=%q)", err, trim(stdout.String()), trim(stderr.String()))
	}
	if !resp.OK {
		if resp.Error == "" {
			resp.Error = "task failed"
		}
		return nil, fmt.Errorf("%s", resp.Error)
	}
	return resp.Output, nil
}

func trim(s string) string {
	const max = 4000
	s = string(bytes.TrimSpace([]byte(s)))
	if len(s) > max {
		return s[:max] + "..."
	}
	return s
}
