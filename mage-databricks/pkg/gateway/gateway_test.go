package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestGatewayHealthz(t *testing.T) {
	q := NewMemoryTaskQueue()
	h := NewGatewayHandler(q, nil)

	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()

	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rec.Code)
	}
	if rec.Body.String() != `{"status":"ok"}` {
		t.Fatalf("unexpected body: %s", rec.Body.String())
	}
}

func TestGatewayTaskDispatch(t *testing.T) {
	q := NewMemoryTaskQueue()
	h := NewGatewayHandler(q, nil)

	payload := TaskDispatchPayload{
		PipelineID: "mangadex_ingest",
		TaskName:   "fetch_chapters",
		Payload:    map[string]any{"source": "api"},
	}
	data, _ := json.Marshal(payload)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(data))
	rec := httptest.NewRecorder()

	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusAccepted {
		t.Fatalf("expected 202 Accepted, got %d", rec.Code)
	}
	if q.Len() != 1 {
		t.Fatalf("expected queue length 1, got %d", q.Len())
	}

	popped, err := q.Pop()
	if err != nil {
		t.Fatalf("unexpected pop err: %v", err)
	}
	if popped.PipelineID != "mangadex_ingest" || popped.TaskName != "fetch_chapters" {
		t.Fatalf("unexpected popped task: %+v", popped)
	}
}

func TestTaskRegistryLifecycle(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return map[string]any{"echo": rec.TaskName, "pipeline": rec.PipelineID}, nil
	})
	reg := NewTaskRegistry(exec)

	rec := reg.Submit("pipe1", "task_a", map[string]any{"k": "v"})
	if rec.ID == "" {
		t.Fatal("expected task id")
	}

	// Wait for async execution.
	deadline := time.Now().Add(2 * time.Second)
	for {
		got, ok := reg.Get(rec.ID)
		if !ok {
			t.Fatal("task not found in registry")
		}
		if got.Status == StatusCompleted || got.Status == StatusFailed {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("task did not finish, status=%s", got.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}

	got, _ := reg.Get(rec.ID)
	if got.Status != StatusCompleted {
		t.Fatalf("expected completed, got %s (err=%s)", got.Status, got.Error)
	}
	out, ok := got.Output.(map[string]any)
	if !ok || out["echo"] != "task_a" {
		t.Fatalf("unexpected output: %#v", got.Output)
	}
}

func TestTaskRegistryFailure(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return nil, fmt.Errorf("boom")
	})
	reg := NewTaskRegistry(exec)
	rec := reg.Submit("p", "t", nil)

	deadline := time.Now().Add(2 * time.Second)
	for {
		got, _ := reg.Get(rec.ID)
		if got.Status == StatusFailed {
			if got.Error != "boom" {
				t.Fatalf("expected error 'boom', got %q", got.Error)
			}
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("task did not fail, status=%s", got.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestGatewayTaskStatusEndpoint(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return "done", nil
	})
	reg := NewTaskRegistry(exec)
	q := NewMemoryTaskQueue()
	h := NewGatewayHandler(q, reg)

	// Dispatch
	payload := TaskDispatchPayload{PipelineID: "p1", TaskName: "t1", Payload: map[string]any{"x": 1}}
	data, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(data))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", rec.Code)
	}

	var resp map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("bad response json: %v", err)
	}
	taskID, _ := resp["task_id"].(string)
	if taskID == "" {
		t.Fatalf("expected task_id in response, got %s", rec.Body.String())
	}

	// Poll status until completed
	deadline := time.Now().Add(2 * time.Second)
	var statusRec TaskRecord
	for {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/tasks/"+taskID, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &statusRec); err != nil {
			t.Fatalf("bad status json: %v", err)
		}
		if statusRec.Status == StatusCompleted || statusRec.Status == StatusFailed {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("task did not complete, status=%s", statusRec.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}

	if statusRec.Status != StatusCompleted {
		t.Fatalf("expected completed, got %s", statusRec.Status)
	}
	if statusRec.Output != "done" {
		t.Fatalf("expected output 'done', got %#v", statusRec.Output)
	}

	// Unknown task -> 404
	req = httptest.NewRequest(http.MethodGet, "/api/v1/tasks/task-999", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestTaskRegistryDuplicateDispatch(t *testing.T) {
	release := make(chan struct{})
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		<-release
		return "ok", nil
	})
	reg := NewTaskRegistry(exec)

	r1 := reg.Submit("p", "dup", map[string]any{"a": 1})
	r2 := reg.Submit("p", "dup", map[string]any{"a": 1})
	if r1.ID != r2.ID {
		t.Fatalf("expected dedup to same task, got %s vs %s", r1.ID, r2.ID)
	}

	// Different payload = different task.
	r3 := reg.Submit("p", "dup", map[string]any{"a": 2})
	if r3.ID == r1.ID {
		t.Fatal("expected distinct task for different payload")
	}

	close(release)
	deadline := time.Now().Add(2 * time.Second)
	for {
		g1, _ := reg.Get(r1.ID)
		g3, _ := reg.Get(r3.ID)
		if g1.Status == StatusCompleted && g3.Status == StatusCompleted {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("tasks did not complete: %s %s", g1.Status, g3.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestTaskRegistryTerminate(t *testing.T) {
	release := make(chan struct{})
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		select {
		case <-release:
			return "late", nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	})
	reg := NewTaskRegistry(exec)

	rec := reg.Submit("p", "slow", nil)
	deadline := time.Now().Add(2 * time.Second)
	for {
		g, _ := reg.Get(rec.ID)
		if g.Status == StatusRunning {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("task never ran, status=%s", g.Status)
		}
		time.Sleep(2 * time.Millisecond)
	}

	if !reg.Terminate(rec.ID) {
		t.Fatal("expected Terminate to succeed")
	}
	if reg.Terminate(rec.ID) {
		t.Fatal("expected second Terminate to fail on terminal state")
	}

	deadline = time.Now().Add(2 * time.Second)
	for {
		g, _ := reg.Get(rec.ID)
		if g.Status == StatusTerminated {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("task did not terminate, status=%s", g.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}
	close(release)
}

func TestRetryExecutor(t *testing.T) {
	attempts := 0
	inner := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		attempts++
		if attempts < 3 {
			return nil, errors.New("transient")
		}
		return "ok", nil
	})
	re := &RetryExecutor{Inner: inner, Attempts: 3, BaseDelay: time.Millisecond}
	out, err := re.Execute(context.Background(), &TaskRecord{})
	if err != nil {
		t.Fatalf("expected success, got %v", err)
	}
	if out != "ok" || attempts != 3 {
		t.Fatalf("unexpected out=%v attempts=%d", out, attempts)
	}

	// Non-retryable error fails immediately.
	attempts = 0
	inner2 := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		attempts++
		return nil, NonRetryable(errors.New("fatal"))
	})
	re2 := &RetryExecutor{Inner: inner2, Attempts: 5, BaseDelay: time.Millisecond}
	_, err = re2.Execute(context.Background(), &TaskRecord{})
	if err == nil || attempts != 1 {
		t.Fatalf("expected 1 attempt, got %d err=%v", attempts, err)
	}

	// Exhausted retries surface last error.
	inner3 := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return nil, errors.New("always")
	})
	re3 := &RetryExecutor{Inner: inner3, Attempts: 2, BaseDelay: time.Millisecond}
	_, err = re3.Execute(context.Background(), &TaskRecord{})
	if err == nil || err.Error() != "always" {
		t.Fatalf("expected 'always', got %v", err)
	}
}

func TestTimeoutExecutor(t *testing.T) {
	inner := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(500 * time.Millisecond):
			return "late", nil
		}
	})
	te := &TimeoutExecutor{Inner: inner, Timeout: 50 * time.Millisecond}
	_, err := te.Execute(context.Background(), &TaskRecord{})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected deadline exceeded, got %v", err)
	}
}

func TestGatewayAuthHook(t *testing.T) {
	q := NewMemoryTaskQueue()
	reg := NewTaskRegistry(nil)
	h := NewGatewayHandler(q, reg)
	h.SetAuth(func(r *http.Request, p TaskDispatchPayload) error {
		if r.Header.Get("Authorization") != "Bearer good" {
			return errors.New("bad token")
		}
		return nil
	})

	payload := TaskDispatchPayload{PipelineID: "p", TaskName: "t"}
	data, _ := json.Marshal(payload)

	// Rejected without token.
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(data))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}

	// Accepted with token.
	req = httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(data))
	req.Header.Set("Authorization", "Bearer good")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", rec.Code)
	}
}

func TestGatewayMaxBody(t *testing.T) {
	q := NewMemoryTaskQueue()
	h := NewGatewayHandler(q, nil)
	h.SetMaxBodyBytes(64)

	// 500 bytes of valid JSON padding exceeds the 64-byte cap.
	payload := map[string]any{
		"pipeline_id": "p",
		"task_name":   "t",
		"payload":     map[string]any{"blob": string(bytes.Repeat([]byte("y"), 500))},
	}
	big, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(big))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d", rec.Code)
	}
}

func TestGatewayTerminateEndpoint(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		select {
		case <-release:
			return "done", nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	})
	reg := NewTaskRegistry(exec)
	h := NewGatewayHandler(NewMemoryTaskQueue(), reg)

	payload := TaskDispatchPayload{PipelineID: "p", TaskName: "slow"}
	data, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tasks/dispatch", bytes.NewReader(data))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	var resp map[string]any
	json.Unmarshal(rec.Body.Bytes(), &resp)
	taskID := resp["task_id"].(string)

	// Wait until running, then DELETE.
	deadline := time.Now().Add(2 * time.Second)
	for {
		g, _ := reg.Get(taskID)
		if g.Status == StatusRunning {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("never ran: %s", g.Status)
		}
		time.Sleep(2 * time.Millisecond)
	}

	req = httptest.NewRequest(http.MethodDelete, "/api/v1/tasks/"+taskID, nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	deadline = time.Now().Add(2 * time.Second)
	for {
		g, _ := reg.Get(taskID)
		if g.Status == StatusTerminated {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("not terminated: %s", g.Status)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestMaxActiveConcurrency(t *testing.T) {
	var cur, maxSeen int32 //nolint:unused
	release := make(chan struct{})
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		c := atomic.AddInt32(&cur, 1)
		for {
			m := atomic.LoadInt32(&maxSeen)
			if c <= m || atomic.CompareAndSwapInt32(&maxSeen, m, c) {
				break
			}
		}
		<-release
		atomic.AddInt32(&cur, -1)
		return "ok", nil
	})
	reg := NewTaskRegistry(exec)
	reg.SetMaxActive(2)

	var ids []string
	for i := 0; i < 5; i++ {
		r := reg.Submit("p", "t", map[string]any{"i": i})
		ids = append(ids, r.ID)
	}
	time.Sleep(100 * time.Millisecond)
	if got := atomic.LoadInt32(&maxSeen); got > 2 {
		t.Fatalf("max concurrency exceeded: %d", got)
	}
	close(release)

	deadline := time.Now().Add(2 * time.Second)
	for {
		done := true
		for _, id := range ids {
			g, _ := reg.Get(id)
			if g.Status != StatusCompleted {
				done = false
			}
		}
		if done {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("tasks did not complete")
		}
		time.Sleep(5 * time.Millisecond)
	}
}
