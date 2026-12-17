package runner

import (
	"context"
	"testing"
)

type MockContainerRunner struct {
	LastConfig ContainerTaskConfig
	Output     string
	Err        error
}

func (m *MockContainerRunner) RunTask(ctx context.Context, cfg ContainerTaskConfig) (string, error) {
	m.LastConfig = cfg
	return m.Output, m.Err
}

func TestPodmanRunnerArgsValidation(t *testing.T) {
	r := &PodmanRunner{PodmanBin: "fake-podman"}
	_, err := r.RunTask(context.Background(), ContainerTaskConfig{Image: ""})
	if err == nil {
		t.Fatal("expected error when image is empty, got nil")
	}
}

func TestMockContainerRunner(t *testing.T) {
	mock := &MockContainerRunner{
		Output: `{"status": "success", "processed_records": 100}`,
		Err:    nil,
	}

	cfg := ContainerTaskConfig{
		Image:   "python:3.12-slim",
		Command: []string{"python", "-c", "import json; print(json.dumps({'status': 'success'}))"},
		Env:     map[string]string{"PIPELINE_ID": "mangadex_sync"},
	}

	out, err := mock.RunTask(context.Background(), cfg)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if mock.LastConfig.Image != "python:3.12-slim" {
		t.Errorf("expected image python:3.12-slim, got %s", mock.LastConfig.Image)
	}

	if out != `{"status": "success", "processed_records": 100}` {
		t.Errorf("unexpected output: %s", out)
	}
}
