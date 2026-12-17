package runner

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// writeFakePodman creates an executable shell script that records its args
// and emits canned output, returning its path.
func writeFakePodman(t *testing.T, body string) string {
	t.Helper()
	dir := t.TempDir()
	p := filepath.Join(dir, "fakepodman")
	if err := os.WriteFile(p, []byte("#!/bin/sh\n"+body), 0o755); err != nil {
		t.Fatal(err)
	}
	return p
}

// TestRunTaskBuildsPodmanArgs verifies the arg vector passed to podman.
func TestRunTaskBuildsPodmanArgs(t *testing.T) {
	argsFile := filepath.Join(t.TempDir(), "args")
	script := writeFakePodman(t, `printf '%s\n' "$@" > "`+argsFile+`"`+"\n"+`echo '{"ok":true}'`)

	r := &PodmanRunner{PodmanBin: script}
	out, err := r.RunTask(context.Background(), ContainerTaskConfig{
		Image:   "python:3.12-slim",
		Command: []string{"python", "-c", "print(1)"},
		Env:     map[string]string{"A": "1", "B": "2"},
		WorkDir: "/work",
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.Contains(out, `"ok":true`) {
		t.Fatalf("unexpected output: %q", out)
	}

	data, err := os.ReadFile(argsFile)
	if err != nil {
		t.Fatalf("fake podman did not record args: %v", err)
	}
	args := string(data)
	for _, want := range []string{"run", "--rm", "-w", "/work", "python:3.12-slim", "python", "-c", "print(1)", "-e", "A=1", "-e", "B=2"} {
		// -e flags appear as separate lines; check presence of each token.
		if !strings.Contains("\n"+args+"\n", "\n"+want+"\n") {
			t.Errorf("args missing %q; got:\n%s", want, args)
		}
	}
}

// TestRunTaskPropagatesFailure: non-zero exit surfaces output + error.
func TestRunTaskPropagatesFailure(t *testing.T) {
	script := writeFakePodman(t, `echo 'boom output'; exit 3`)
	r := &PodmanRunner{PodmanBin: script}
	out, err := r.RunTask(context.Background(), ContainerTaskConfig{
		Image:   "img",
		Command: []string{"false"},
	})
	if err == nil {
		t.Fatal("expected error")
	}
	if !strings.Contains(out, "boom output") {
		t.Fatalf("expected captured output, got %q", out)
	}
	if !strings.Contains(err.Error(), "podman task execution failed") {
		t.Fatalf("unexpected error: %v", err)
	}
}

// TestRunTaskContextCancel kills a hung podman invocation.
func TestRunTaskContextCancel(t *testing.T) {
	// sleep holds stdout open after the shell is killed, so keep it short.
	script := writeFakePodman(t, `sleep 2`)
	r := &PodmanRunner{PodmanBin: script}
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	_, err := r.RunTask(ctx, ContainerTaskConfig{Image: "img"})
	if err == nil {
		t.Fatal("expected error on ctx cancel")
	}
}

// TestRunTaskEmptyImage already covered but assert message text.
func TestRunTaskEmptyImageMessage(t *testing.T) {
	r := &PodmanRunner{PodmanBin: "definitely-not-a-real-binary"}
	_, err := r.RunTask(context.Background(), ContainerTaskConfig{Image: ""})
	if err == nil || !strings.Contains(err.Error(), "image") {
		t.Fatalf("unexpected error: %v", err)
	}
}
