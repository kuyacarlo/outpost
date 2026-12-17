package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// TestCanTransitionMatrix exercises the full status transition table.
func TestCanTransitionMatrix(t *testing.T) {
	legal := [][2]TaskStatus{
		{StatusQueued, StatusRunning},
		{StatusQueued, StatusTerminated},
		{StatusRunning, StatusCompleted},
		{StatusRunning, StatusFailed},
		{StatusRunning, StatusTerminated},
	}
	for _, tr := range legal {
		if !canTransition(tr[0], tr[1]) {
			t.Errorf("expected %s -> %s to be legal", tr[0], tr[1])
		}
	}

	illegal := [][2]TaskStatus{
		{StatusQueued, StatusCompleted},
		{StatusQueued, StatusFailed},
		{StatusQueued, StatusQueued},
		{StatusRunning, StatusQueued},
		{StatusRunning, StatusRunning},
		{StatusCompleted, StatusRunning},
		{StatusCompleted, StatusFailed},
		{StatusCompleted, StatusTerminated},
		{StatusCompleted, StatusCompleted},
		{StatusFailed, StatusRunning},
		{StatusFailed, StatusCompleted},
		{StatusFailed, StatusTerminated},
		{StatusTerminated, StatusRunning},
		{StatusTerminated, StatusCompleted},
		{StatusTerminated, StatusFailed},
	}
	for _, tr := range illegal {
		if canTransition(tr[0], tr[1]) {
			t.Errorf("expected %s -> %s to be illegal", tr[0], tr[1])
		}
	}
}

// TestTransitionLockedRejectsIllegal ensures the registry refuses illegal
// transitions instead of silently corrupting state.
func TestTransitionLockedRejectsIllegal(t *testing.T) {
	reg := NewTaskRegistry(nil)
	rec := &TaskRecord{ID: "t1", Status: StatusCompleted}

	reg.mu.Lock()
	err := reg.transitionLocked(rec, StatusRunning, nil, "")
	reg.mu.Unlock()
	if !errors.Is(err, ErrIllegalTransition) {
		t.Fatalf("expected ErrIllegalTransition, got %v", err)
	}
	if rec.Status != StatusCompleted {
		t.Fatalf("status mutated on illegal transition: %s", rec.Status)
	}
}

// TestTerminalStatusSet verifies all terminal states report terminal().
func TestTerminalStatusSet(t *testing.T) {
	for _, s := range []TaskStatus{StatusCompleted, StatusFailed, StatusTerminated} {
		if !s.terminal() {
			t.Errorf("expected %s terminal", s)
		}
	}
	for _, s := range []TaskStatus{StatusQueued, StatusRunning} {
		if s.terminal() {
			t.Errorf("expected %s non-terminal", s)
		}
	}
}

// TestDedupAfterTerminal: once a task finishes, re-submitting the same
// payload creates a fresh task instead of returning the dead record.
func TestDedupAfterTerminal(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return "done", nil
	})
	reg := NewTaskRegistry(exec)

	r1 := reg.Submit("p", "t", map[string]any{"k": 1})
	waitForStatus(t, reg, r1.ID, StatusCompleted)

	r2 := reg.Submit("p", "t", map[string]any{"k": 1})
	if r2.ID == r1.ID {
		t.Fatal("expected new task id after terminal state")
	}
	waitForStatus(t, reg, r2.ID, StatusCompleted)
}

// TestDedupWhileRunning: a duplicate submit while the first is still
// non-terminal returns the same record (no duplicate execution).
func TestDedupWhileRunning(t *testing.T) {
	release := make(chan struct{})
	var calls int32
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		select {
		case <-release:
			return "ok", nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	})
	reg := NewTaskRegistry(exec)

	r1 := reg.Submit("p", "dup", map[string]any{"x": 1})
	r2 := reg.Submit("p", "dup", map[string]any{"x": 1})
	if r1.ID != r2.ID {
		t.Fatalf("expected dedup, got %s vs %s", r1.ID, r2.ID)
	}
	_ = calls
	close(release)
	waitForStatus(t, reg, r1.ID, StatusCompleted)
}

// TestDifferentTaskNamesNotDeduped: dedup key includes pipeline+task+payload.
func TestDifferentTaskNamesNotDeduped(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return "ok", nil
	})
	reg := NewTaskRegistry(exec)
	r1 := reg.Submit("p", "a", map[string]any{"x": 1})
	r2 := reg.Submit("p", "b", map[string]any{"x": 1})
	r3 := reg.Submit("q", "a", map[string]any{"x": 1})
	if r1.ID == r2.ID || r1.ID == r3.ID || r2.ID == r3.ID {
		t.Fatal("expected distinct tasks for distinct keys")
	}
}

func waitForStatus(t *testing.T, reg *TaskRegistry, id string, want TaskStatus) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for {
		g, ok := reg.Get(id)
		if !ok {
			t.Fatalf("task %s not found", id)
		}
		if g.Status == want {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("task %s status=%s, want %s", id, g.Status, want)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// TestRegistryNilExecutorLeavesQueued: without an executor tasks stay queued.
func TestRegistryNilExecutorLeavesQueued(t *testing.T) {
	reg := NewTaskRegistry(nil)
	rec := reg.Submit("p", "t", nil)
	g, _ := reg.Get(rec.ID)
	if g.Status != StatusQueued {
		t.Fatalf("expected queued, got %s", g.Status)
	}
	// Terminate a queued task works.
	if !reg.Terminate(rec.ID) {
		t.Fatal("expected terminate of queued task to succeed")
	}
}

// TestMaxActiveQueuesTasks: with maxActive=1, a second task waits queued
// until the first finishes.
func TestMaxActiveQueuesTasks(t *testing.T) {
	release := make(chan struct{})
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		<-release
		return "ok", nil
	})
	reg := NewTaskRegistry(exec)
	reg.SetMaxActive(1)

	r1 := reg.Submit("p", "first", nil)
	r2 := reg.Submit("p", "second", nil)

	// Slot assignment order is not guaranteed; wait until exactly one task
	// holds the single slot (running) and the other is still queued.
	deadline := time.Now().Add(2 * time.Second)
	for {
		g1, _ := reg.Get(r1.ID)
		g2, _ := reg.Get(r2.ID)
		running, queued := 0, 0
		for _, s := range []TaskStatus{g1.Status, g2.Status} {
			switch s {
			case StatusRunning:
				running++
			case StatusQueued:
				queued++
			}
		}
		if running == 1 && queued == 1 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("expected 1 running + 1 queued, got %s %s", g1.Status, g2.Status)
		}
		time.Sleep(2 * time.Millisecond)
	}

	close(release)
	waitForStatus(t, reg, r2.ID, StatusCompleted)
}

// TestTerminateQueuedTaskWhileSlotBusy covers the queued-termination path.
func TestTerminateQueuedTaskWhileSlotBusy(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		<-release
		return "ok", nil
	})
	reg := NewTaskRegistry(exec)
	reg.SetMaxActive(1)

	r1 := reg.Submit("p", "first", nil)
	r2 := reg.Submit("p", "second", nil)
	time.Sleep(50 * time.Millisecond) // let r1 grab the slot

	if !reg.Terminate(r2.ID) {
		t.Fatal("expected terminate of queued task to succeed")
	}
	g, _ := reg.Get(r2.ID)
	if g.Status != StatusTerminated {
		t.Fatalf("expected terminated, got %s", g.Status)
	}
	_ = r1
}

// TestRetryBackoff verifies the exponential backoff schedule and cap.
func TestRetryBackoff(t *testing.T) {
	cases := []struct {
		n    int
		want time.Duration
	}{
		{1, 100 * time.Millisecond},
		{2, 200 * time.Millisecond},
		{3, 400 * time.Millisecond},
		{4, 800 * time.Millisecond},
		{5, 1600 * time.Millisecond},
		{6, 2000 * time.Millisecond}, // capped at maxBackoff
		{10, 2000 * time.Millisecond},
	}
	for _, c := range cases {
		if got := retryBackoff(c.n); got != c.want {
			t.Errorf("retryBackoff(%d)=%v, want %v", c.n, got, c.want)
		}
	}
}

// TestRetryExecutorContextCancelDuringBackoff: ctx cancellation during the
// backoff sleep aborts the retry loop.
func TestRetryExecutorContextCancelDuringBackoff(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	inner := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		cancel() // cancel during first failure
		return nil, errors.New("transient")
	})
	re := &RetryExecutor{Inner: inner, Attempts: 5, BaseDelay: 50 * time.Millisecond}
	_, err := re.Execute(ctx, &TaskRecord{})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected context.Canceled, got %v", err)
	}
}

// TestRetryExecutorZeroAttemptsDefaultsToOne.
func TestRetryExecutorZeroAttemptsDefaultsToOne(t *testing.T) {
	var calls int
	inner := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		calls++
		return nil, errors.New("x")
	})
	re := &RetryExecutor{Inner: inner, Attempts: 0, BaseDelay: time.Millisecond}
	re.Execute(context.Background(), &TaskRecord{})
	if calls != 1 {
		t.Fatalf("expected 1 attempt, got %d", calls)
	}
}

// TestRetryableErrorWrapPreservesCause.
func TestRetryableErrorWrapPreservesCause(t *testing.T) {
	base := errors.New("root cause")
	err := NonRetryable(base)
	var rn *RetryableError
	if !errors.As(err, &rn) {
		t.Fatal("expected RetryableError")
	}
	if rn.Retryable {
		t.Fatal("expected Retryable=false")
	}
	if !errors.Is(err, base) {
		t.Fatal("expected unwrap to preserve cause")
	}
	if err.Error() != "root cause" {
		t.Fatalf("unexpected message: %s", err.Error())
	}
}

// TestTimeoutExecutorZeroTimeoutPassesThrough.
func TestTimeoutExecutorZeroTimeoutPassesThrough(t *testing.T) {
	ran := false
	inner := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		ran = true
		return "ok", nil
	})
	te := &TimeoutExecutor{Inner: inner, Timeout: 0}
	out, err := te.Execute(context.Background(), &TaskRecord{})
	if err != nil || out != "ok" || !ran {
		t.Fatalf("unexpected: out=%v err=%v ran=%v", out, err, ran)
	}
}

// --- HTTP-level validation tests ---

func TestDispatchMissingFields(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), nil)
	for _, body := range []string{
		`{"pipeline_id":"p"}`,
		`{"task_name":"t"}`,
		`{}`,
	} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", strings.NewReader(body))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("body %s: expected 400, got %d", body, rec.Code)
		}
	}
}

func TestDispatchInvalidJSON(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), nil)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", strings.NewReader("{not json"))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestDeleteUnknownTask404(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), NewTaskRegistry(nil))
	req := httptest.NewRequest(http.MethodDelete, "/api/v1/tasks/nope", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestDeleteTerminalTask409(t *testing.T) {
	reg := NewTaskRegistry(ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return "done", nil
	}))
	h := NewGatewayHandler(NewMemoryTaskQueue(), reg)

	rec0 := reg.Submit("p", "t", nil)
	waitForStatus(t, reg, rec0.ID, StatusCompleted)

	req := httptest.NewRequest(http.MethodDelete, "/api/v1/tasks/"+rec0.ID, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409, got %d body=%s", rec.Code, rec.Body.String())
	}
}

func TestDeleteWithoutRegistry501(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), nil)
	req := httptest.NewRequest(http.MethodDelete, "/api/v1/tasks/x", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotImplemented {
		t.Fatalf("expected 501, got %d", rec.Code)
	}
}

func TestGetWithoutRegistry501(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), nil)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/tasks/x", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotImplemented {
		t.Fatalf("expected 501, got %d", rec.Code)
	}
}

func TestUnknownRoute404(t *testing.T) {
	h := NewGatewayHandler(NewMemoryTaskQueue(), nil)
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/v1/nope"},
		{http.MethodPost, "/api/v1/tasks/other"},
		{http.MethodPut, "/api/v1/tasks/dispatch"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s %s: expected 404, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

// TestTaskRecordJSONShape ensures the status endpoint serializes fields the
// polling clients rely on.
func TestTaskRecordJSONShape(t *testing.T) {
	reg := NewTaskRegistry(ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return map[string]any{"k": "v"}, nil
	}))
	rec := reg.Submit("pipe", "task", map[string]any{"a": 1})
	waitForStatus(t, reg, rec.ID, StatusCompleted)

	g, _ := reg.Get(rec.ID)
	b, _ := json.Marshal(g)
	var m map[string]any
	json.Unmarshal(b, &m)
	for _, key := range []string{"id", "pipeline_id", "task_name", "status", "output", "created_at", "updated_at"} {
		if _, ok := m[key]; !ok {
			t.Errorf("missing json key %q in %s", key, b)
		}
	}
	if m["status"] != "completed" {
		t.Errorf("unexpected status: %v", m["status"])
	}
}
