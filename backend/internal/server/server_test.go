package server

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"outpost/backend/internal/engine"
	"outpost/backend/internal/store"
	"outpost/backend/internal/worker"
)

const testToken = "secret"

func testServer(t *testing.T, token string) (*Server, *store.Store, *engine.Engine) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	script, _ := filepath.Abs("../../engine/worker.py")
	eng := engine.New(st, worker.Config{
		Python:     "python3",
		Script:     script,
		DataDir:    t.TempDir(),
		DBPath:     st.Path(),
		Handlers:   "examples.handlers",
		WorkingDir: mustAbs(t, "../.."),
	})
	return New(st, eng, token), st, eng
}

func mustAbs(t *testing.T, p string) string {
	t.Helper()
	abs, err := filepath.Abs(p)
	if err != nil {
		t.Fatal(err)
	}
	return abs
}

func do(srv *Server, method, path, token string, body any) *httptest.ResponseRecorder {
	var reader *bytes.Reader
	if body == nil {
		reader = bytes.NewReader(nil)
	} else if s, ok := body.(string); ok {
		reader = bytes.NewReader([]byte(s))
	} else {
		b, _ := json.Marshal(body)
		reader = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, reader)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	return rec
}

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode body %q: %v", rec.Body.String(), err)
	}
	return out
}

func waitServerRun(t *testing.T, srv *Server, id string) map[string]any {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		rec := do(srv, "GET", "/api/v1/runs/"+id, testToken, nil)
		body := decode(t, rec)
		status, _ := body["status"].(string)
		if status == "passed" || status == "failed" || status == "cancelled" {
			return body
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("run %s did not finish", id)
	return nil
}

var simpleChain = map[string]any{
	"id":   "chain",
	"name": "Chain",
	"tasks": []map[string]any{
		{"id": "seed", "type": "sql", "query": "CREATE TABLE raw (v REAL); INSERT INTO raw VALUES (10), (20);"},
		{"id": "total", "type": "sql", "depends_on": []string{"seed"}, "output_table": "total_out", "query": "SELECT SUM(v) AS total FROM raw"},
	},
}

func TestHealthzOpenWithoutAuth(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "GET", "/healthz", "", nil)
	if rec.Code != 200 || decode(t, rec)["status"] != "ok" {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestAPIRequiresToken(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "GET", "/api/v1/pipelines", "", nil)
	if rec.Code != 401 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestAPIRejectsWrongToken(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "GET", "/api/v1/pipelines", "wrong", nil)
	if rec.Code != 401 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestDeletePipeline(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "DELETE", "/api/v1/pipelines/chain", testToken, nil)
	if rec.Code != 200 || decode(t, rec)["deleted"] != true {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	rec = do(srv, "DELETE", "/api/v1/pipelines/chain", testToken, nil)
	if rec.Code != 404 {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestCreatePipelineReturns201(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	if rec.Code != 201 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	body := decode(t, rec)
	if body["id"] != "chain" || body["created_at"] == nil {
		t.Fatalf("unexpected body: %v", body)
	}
}

func TestUpsertPipelineReturns200(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	if rec.Code != 200 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestCreatePipelineInvalidJSON(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/pipelines", testToken, "{not json")
	if rec.Code != 400 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestCreatePipelineDerivesID(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/pipelines", testToken, map[string]any{
		"name":  "Sales Rollup!",
		"tasks": []map[string]any{{"id": "a", "type": "sql", "query": "SELECT 1"}},
	})
	if rec.Code != 201 || decode(t, rec)["id"] != "sales-rollup" {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestCreatePipelineRejectsCycle(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/pipelines", testToken, map[string]any{
		"id":   "cyclic",
		"name": "Cyclic",
		"tasks": []map[string]any{
			{"id": "a", "type": "sql", "query": "SELECT 1", "depends_on": []string{"b"}},
			{"id": "b", "type": "sql", "query": "SELECT 1", "depends_on": []string{"a"}},
		},
	})
	if rec.Code != 400 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestListAndGetPipeline(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "GET", "/api/v1/pipelines", testToken, nil)
	body := decode(t, rec)
	list, _ := body["pipelines"].([]any)
	if rec.Code != 200 || len(list) != 1 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	rec = do(srv, "GET", "/api/v1/pipelines/chain", testToken, nil)
	if rec.Code != 200 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestGetPipeline404(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "GET", "/api/v1/pipelines/missing", testToken, nil)
	if rec.Code != 404 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestCreateRunExecutesPipeline(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "POST", "/api/v1/pipelines/chain/runs", testToken, map[string]any{"payload": map[string]any{"week": 1}})
	if rec.Code != 202 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	body := decode(t, rec)
	run := waitServerRun(t, srv, body["run_id"].(string))
	if run["status"] != "passed" {
		t.Fatalf("run failed: %v", run)
	}
	rec = do(srv, "GET", "/api/v1/tables/total_out", testToken, nil)
	if rec.Code != 200 {
		t.Fatalf("table code=%d body=%s", rec.Code, rec.Body.String())
	}
	table := decode(t, rec)
	rows := table["rows"].([]any)
	if rows[0].([]any)[0].(float64) != 30 {
		t.Fatalf("unexpected rows: %v", rows)
	}
	rec = do(srv, "GET", "/api/v1/runs", testToken, nil)
	if rec.Code != 200 || len(decode(t, rec)["runs"].([]any)) != 1 {
		t.Fatalf("list runs: %s", rec.Body.String())
	}
}

func TestCreateRunEmptyBodyAllowed(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "POST", "/api/v1/pipelines/chain/runs", testToken, nil)
	if rec.Code != 202 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestCreateRunUnknownPipeline404(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/pipelines/missing/runs", testToken, map[string]any{})
	if rec.Code != 404 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestCreateRunInvalidJSON400(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "POST", "/api/v1/pipelines/chain/runs", testToken, "{bad")
	if rec.Code != 400 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestRun404s(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	if rec := do(srv, "GET", "/api/v1/runs/missing", testToken, nil); rec.Code != 404 {
		t.Fatalf("get code=%d", rec.Code)
	}
	if rec := do(srv, "POST", "/api/v1/runs/missing/cancel", testToken, nil); rec.Code != 404 {
		t.Fatalf("cancel code=%d", rec.Code)
	}
}

func TestCancelTerminalRun409(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	do(srv, "POST", "/api/v1/pipelines", testToken, simpleChain)
	rec := do(srv, "POST", "/api/v1/pipelines/chain/runs", testToken, nil)
	id := decode(t, rec)["run_id"].(string)
	waitServerRun(t, srv, id)
	rec = do(srv, "POST", "/api/v1/runs/"+id+"/cancel", testToken, nil)
	if rec.Code != 409 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestTableListAndPreview(t *testing.T) {
	srv, st, _ := testServer(t, testToken)
	_, err := st.DB().Exec(`CREATE TABLE "user.events" (id INTEGER, label TEXT); INSERT INTO "user.events" VALUES (1, 'a');`)
	if err != nil {
		t.Fatal(err)
	}
	rec := do(srv, "GET", "/api/v1/tables", testToken, nil)
	if rec.Code != 200 || len(decode(t, rec)["tables"].([]any)) != 1 {
		t.Fatalf("tables: %s", rec.Body.String())
	}
	rec = do(srv, "GET", "/api/v1/tables/user.events", testToken, nil)
	if rec.Code != 200 || decode(t, rec)["row_count"].(float64) != 1 {
		t.Fatalf("preview: %s", rec.Body.String())
	}
	rec = do(srv, "GET", "/api/v1/tables/missing", testToken, nil)
	if rec.Code != 404 {
		t.Fatalf("missing code=%d", rec.Code)
	}
}

func TestTasksDispatchFlow(t *testing.T) {
	srv, _, eng := testServer(t, testToken)
	rec := do(srv, "POST", "/api/v1/tasks/dispatch", testToken, map[string]any{
		"pipeline_id": "p1", "task_name": "echo", "payload": map[string]any{"x": 2},
	})
	if rec.Code != 202 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	body := decode(t, rec)
	id := body["task_id"].(string)
	eng.Wait()
	rec = do(srv, "GET", "/api/v1/tasks/"+id, testToken, nil)
	if rec.Code != 200 || decode(t, rec)["status"] != "passed" {
		t.Fatalf("task: %s", rec.Body.String())
	}
	rec = do(srv, "DELETE", "/api/v1/tasks/"+id, testToken, nil)
	if rec.Code != 409 {
		t.Fatalf("delete terminal code=%d", rec.Code)
	}
}

func TestTasksDispatchValidation(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	if rec := do(srv, "POST", "/api/v1/tasks/dispatch", testToken, map[string]any{"pipeline_id": "p"}); rec.Code != 400 {
		t.Fatalf("missing task_name code=%d", rec.Code)
	}
	if rec := do(srv, "POST", "/api/v1/tasks/dispatch", testToken, "{bad"); rec.Code != 400 {
		t.Fatalf("bad json code=%d", rec.Code)
	}
	if rec := do(srv, "GET", "/api/v1/tasks/missing", testToken, nil); rec.Code != 404 {
		t.Fatalf("missing task code=%d", rec.Code)
	}
	if rec := do(srv, "DELETE", "/api/v1/tasks/missing", testToken, nil); rec.Code != 404 {
		t.Fatalf("missing delete code=%d", rec.Code)
	}
}

func TestTaskCancelQueued(t *testing.T) {
	srv, st, _ := testServer(t, testToken)
	if _, err := st.CreateDispatchedTask("task-1", "p1", "echo", nil); err != nil {
		t.Fatal(err)
	}
	rec := do(srv, "DELETE", "/api/v1/tasks/task-1", testToken, nil)
	if rec.Code != 200 || decode(t, rec)["terminated"] != true {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestUnknownRoute404(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	if rec := do(srv, "GET", "/api/v1/nope", testToken, nil); rec.Code != 404 {
		t.Fatalf("code=%d", rec.Code)
	}
	if rec := do(srv, "GET", "/other", testToken, nil); rec.Code != 404 {
		t.Fatalf("code=%d", rec.Code)
	}
}

func TestMethodNotAllowed(t *testing.T) {
	srv, _, _ := testServer(t, testToken)
	if rec := do(srv, "PUT", "/api/v1/pipelines", testToken, map[string]any{}); rec.Code != 405 {
		t.Fatalf("code=%d", rec.Code)
	}
	if rec := do(srv, "POST", "/healthz", "", nil); rec.Code != 405 {
		t.Fatalf("health code=%d", rec.Code)
	}
}

func TestNoTokenDisablesAuth(t *testing.T) {
	srv, _, _ := testServer(t, "")
	rec := do(srv, "GET", "/api/v1/pipelines", "", nil)
	if rec.Code != 200 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}
