package runner

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
)

type ContainerTaskConfig struct {
	Image   string            `json:"image"`
	Command []string          `json:"command"`
	Env     map[string]string `json:"env"`
	WorkDir string            `json:"work_dir"`
}

type ContainerRunner interface {
	RunTask(ctx context.Context, cfg ContainerTaskConfig) (string, error)
}

type PodmanRunner struct {
	PodmanBin string
}

func NewPodmanRunner() *PodmanRunner {
	bin, err := exec.LookPath("podman")
	if err != nil {
		bin = "podman"
	}
	return &PodmanRunner{PodmanBin: bin}
}

func (r *PodmanRunner) RunTask(ctx context.Context, cfg ContainerTaskConfig) (string, error) {
	if cfg.Image == "" {
		return "", fmt.Errorf("container image must not be empty")
	}

	args := []string{"run", "--rm"}
	for k, v := range cfg.Env {
		args = append(args, "-e", fmt.Sprintf("%s=%s", k, v))
	}
	if cfg.WorkDir != "" {
		args = append(args, "-w", cfg.WorkDir)
	}

	args = append(args, cfg.Image)
	args = append(args, cfg.Command...)

	cmd := exec.CommandContext(ctx, r.PodmanBin, args...)
	out, err := cmd.CombinedOutput()
	outputStr := string(out)

	if err != nil {
		return outputStr, fmt.Errorf("podman task execution failed: %w (output: %s)", err, strings.TrimSpace(outputStr))
	}

	return outputStr, nil
}
