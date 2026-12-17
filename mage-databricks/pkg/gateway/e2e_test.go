package gateway

// E2E tests driving the real GatewayHandler over httptest with a real server,
// exercising the full dispatch -> poll -> terminate lifecycle a client would.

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

type dispatchResp struct {
	Status   string `json:"status"`
	Pipeline string `json:"pipeline"`
	Task     string `json:"task"`
	TaskID   string `json:"task_id"`
}

func newE2EServer(t *testing.T, exec TaskExecutor) (*httptest.Server, *TaskRegistry) {
	t.Helper()
	reg := NewTaskRegistry(exec)
	h := NewGatewayHandler(NewMemoryTaskQueue(), reg)
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv, reg
}

func postDispatch(t *testing.T, baseURL, body string) (*http.Response, dispatchResp) {
	t.Helper()
	resp, err := http.Post(baseURL+"/api/v1/tasks/dispatch", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatalf("dispatch POST: %v", err)
	}
	var dr dispatchResp
	json.NewDecoder(resp.Body).Decode(&dr)
	resp.Body.Close()
	return resp, dr
}

func getStatus(t *testing.T, baseURL, id string) TaskRecord {
	t.Helper()
	resp, err := http.Get(baseURL + "/api/v1/tasks/" + id)
	if err != nil {
		t.Fatalf("status GET: %v", err)
	}
	defer resp.Body.Close()
	var rec TaskRecord
	if err := json.NewDecoder(resp.Body).Decode(&rec); err != nil {
		t.Fatalf("decode status: %v", err)
	}
	return rec
}

func pollUntil(t *testing.T, baseURL, id string, wants ...TaskStatus) TaskRecord {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		rec := getStatus(t, baseURL, id)
		for _, w := range wants {
			if rec.Status == w {
				return rec
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("task %s stuck at %s (want %v)", id, rec.Status, wants)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// TestE2EDispatchToCompleted: POST dispatch, poll status until completed,
// assert output content round-trips.
func TestE2EDispatchToCompleted(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return map[string]any{
			"echo_task":    rec.TaskName,
			"echo_payload": rec.Payload,
		}, nil
	})
	srv, _ := newE2EServer(t, exec)

	body := `{"pipeline_id":"e2e_pipe","task_name":"hello","payload":{"msg":"hi"}}`
	resp, dr := postDispatch(t, srv.URL, body)
	if resp.StatusCode != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", resp.StatusCode)
	}
	if dr.TaskID == "" {
		t.Fatal("no task_id in dispatch response")
	}
	if dr.Status != "queued" {
		t.Fatalf("expected queued, got %q", dr.Status)
	}

	rec := pollUntil(t, srv.URL, dr.TaskID, StatusCompleted, StatusFailed)
	if rec.Status != StatusCompleted {
		t.Fatalf("task failed: %s", rec.Error)
	}
	out, ok := rec.Output.(map[string]any)
	if !ok {
		t.Fatalf("output not object: %#v", rec.Output)
	}
	if out["echo_task"] != "hello" {
		t.Fatalf("bad echo_task: %v", out["echo_task"])
	}
	ep, _ := out["echo_payload"].(map[string]any)
	if ep["msg"] != "hi" {
		t.Fatalf("payload not echoed: %v", out["echo_payload"])
	}
}

// TestE2EDispatchToFailed: executor error lands as status=failed with error.
func TestE2EDispatchToFailed(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return nil, NonRetryable(errors.New("e2e failure"))
	})
	srv, _ := newE2EServer(t, exec)

	resp, dr := postDispatch(t, srv.URL, `{"pipeline_id":"p","task_name":"bad","payload":{}}`)
	if resp.StatusCode != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", resp.StatusCode)
	}
	rec := pollUntil(t, srv.URL, dr.TaskID, StatusCompleted, StatusFailed)
	if rec.Status != StatusFailed {
		t.Fatalf("expected failed, got %s", rec.Status)
	}
	if rec.Error == "" {
		t.Fatal("expected error message on failed task")
	}
}

// TestE2EDeleteTerminatesRunning: dispatch a blocking task, DELETE it,
// poll until terminated.
func TestE2EDeleteTerminatesRunning(t *testing.T) {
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
	srv, _ := newE2EServer(t, exec)

	resp, dr := postDispatch(t, srv.URL, `{"pipeline_id":"p","task_name":"slow","payload":{}}`)
	if resp.StatusCode != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", resp.StatusCode)
	}

	// Wait until running before terminating.
	deadline := time.Now().Add(3 * time.Second)
	for {
		rec := getStatus(t, srv.URL, dr.TaskID)
		if rec.Status == StatusRunning {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("never reached running: %s", rec.Status)
		}
		time.Sleep(10 * time.Millisecond)
	}

	req, _ := http.NewRequest(http.MethodDelete, srv.URL+"/api/v1/tasks/"+dr.TaskID, nil)
	delResp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("DELETE: %v", err)
	}
	defer delResp.Body.Close()
	if delResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on DELETE, got %d", delResp.StatusCode)
	}

	rec := pollUntil(t, srv.URL, dr.TaskID, StatusTerminated)
	if rec.Status != StatusTerminated {
		t.Fatalf("expected terminated, got %s", rec.Status)
	}
	if rec.Error != "terminated" {
		t.Fatalf("expected error='terminated', got %q", rec.Error)
	}
}

// TestE2EOversizedBodyRejected: body beyond the cap gets 413.
func TestE2EOversizedBodyRejected(t *testing.T) {
	reg := NewTaskRegistry(nil)
	h := NewGatewayHandler(NewMemoryTaskQueue(), reg)
	h.SetMaxBodyBytes(128)
	srv := httptest.NewServer(h)
	defer srv.Close()

	big := `{"pipeline_id":"p","task_name":"t","payload":{"blob":"` +
		strings.Repeat("x", 500) + `"}}`
	resp, err := http.Post(srv.URL+"/api/v1/tasks/dispatch", "application/json", strings.NewReader(big))
	if err != nil {
		t.Fatalf("POST: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d", resp.StatusCode)
	}
}

// TestE2EInvalidJSONRejected and missing-field rejection over the wire.
func TestE2EBadRequests(t *testing.T) {
	srv, _ := newE2EServer(t, ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		return nil, nil
	}))

	cases := []struct {
		name string
		body string
		want int
	}{
		{"invalid json", `{oops`, http.StatusBadRequest},
		{"missing fields", `{"pipeline_id":"p"}`, http.StatusBadRequest},
		{"empty object", `{}`, http.StatusBadRequest},
	}
	for _, tc := range cases {
		resp, err := http.Post(srv.URL+"/api/v1/tasks/dispatch", "application/json", strings.NewReader(tc.body))
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		resp.Body.Close()
		if resp.StatusCode != tc.want {
			t.Errorf("%s: expected %d, got %d", tc.name, tc.want, resp.StatusCode)
		}
	}
}

// TestE2EHealthzAndUnknownRoute over real HTTP.
func TestE2EHealthzAndUnknownRoute(t *testing.T) {
	srv, _ := newE2EServer(t, nil)

	resp, err := http.Get(srv.URL + "/healthz")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("healthz: %d", resp.StatusCode)
	}

	resp2, err := http.Get(srv.URL + "/nope")
	if err != nil {
		t.Fatal(err)
	}
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown route: %d", resp2.StatusCode)
	}
}

// TestE2EConcurrentDispatches: fire several dispatches, all complete.
func TestE2EConcurrentDispatches(t *testing.T) {
	exec := ExecutorFunc(func(ctx context.Context, rec *TaskRecord) (any, error) {
		time.Sleep(20 * time.Millisecond)
		return rec.TaskName, nil
	})
	srv, _ := newE2EServer(t, exec)

	const n = 5
	ids := make([]string, 0, n)
	for i := 0; i < n; i++ {
		body := `{"pipeline_id":"conc","task_name":"t` + string(rune('a'+i)) + `","payload":{}}`
		resp, dr := postDispatch(t, srv.URL, body)
		if resp.StatusCode != http.StatusAccepted {
			t.Fatalf("dispatch %d: %d", i, resp.StatusCode)
		}
		ids = append(ids, dr.TaskID)
	}
	for _, id := range ids {
		rec := pollUntil(t, srv.URL, id, StatusCompleted, StatusFailed)
		if rec.Status != StatusCompleted {
			t.Fatalf("task %s failed: %s", id, rec.Error)
		}
	}
}

// silence unused import if bytes ends up unneeded
