package engine

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"outpost/backend/internal/dag"
	"outpost/backend/internal/model"
	"outpost/backend/internal/store"
	"outpost/backend/internal/worker"
)

func testEngine(t *testing.T) (*Engine, *store.Store) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	script, err := filepath.Abs("../../engine/worker.py")
	if err != nil {
		t.Fatal(err)
	}
	eng := New(st, worker.Config{
		Python:   "python3",
		Script:   script,
		DataDir:  t.TempDir(),
		DBPath:   st.Path(),
		Handlers: "examples.handlers",
	})
	return eng, st
}

func startPipeline(t *testing.T, st *store.Store, eng *Engine, spec model.PipelineSpec, runID string) {
	t.Helper()
	order, err := dag.Order(spec)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateRun(runID, spec.ID, map[string]any{}, spec, order); err != nil {
		t.Fatal(err)
	}
	eng.StartRun(runID)
}

func waitRun(t *testing.T, st *store.Store, runID string) model.Run {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		run, err := st.GetRun(runID)
		if err == nil && (run.Status == "passed" || run.Status == "failed" || run.Status == "cancelled") {
			return run
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("run %s did not finish", runID)
	return model.Run{}
}

func chainSpec() model.PipelineSpec {
	return model.PipelineSpec{
		ID:   "chain",
		Name: "Chain",
		Tasks: []model.TaskSpec{
			{ID: "seed", Type: "sql", Query: "CREATE TABLE raw (region TEXT, amount REAL); INSERT INTO raw VALUES ('north', 10), ('south', 20)"},
			{ID: "totals", Type: "sql", DependsOn: []string{"seed"}, OutputTable: "totals", Query: "SELECT region, SUM(amount) AS total FROM raw GROUP BY region ORDER BY region"},
			{ID: "summary", Type: "python", DependsOn: []string{"totals"}, Code: "result = {'count': inputs['totals']['row_count']}"},
		},
	}
}

func TestEngineExecutesChain(t *testing.T) {
	eng, st := testEngine(t)
	startPipeline(t, st, eng, chainSpec(), "run-1")
	run := waitRun(t, st, "run-1")
	if run.Status != "passed" || len(run.Tasks) != 3 {
		t.Fatalf("unexpected run: %+v", run)
	}
	for _, task := range run.Tasks {
		if task.Status != "passed" {
			t.Fatalf("task %s status %s", task.ID, task.Status)
		}
	}
	preview, err := st.PreviewTable("totals")
	if err != nil || preview.RowCount != 2 {
		t.Fatalf("preview=%+v err=%v", preview, err)
	}
}

func TestEngineFailureSkipsDownstream(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "fail",
		Name: "Fail",
		Tasks: []model.TaskSpec{
			{ID: "boom", Type: "python", Code: "raise RuntimeError('kaboom')"},
			{ID: "after", Type: "sql", DependsOn: []string{"boom"}, Query: "SELECT 1"},
		},
	}
	startPipeline(t, st, eng, spec, "run-1")
	run := waitRun(t, st, "run-1")
	if run.Status != "failed" {
		t.Fatalf("status=%s", run.Status)
	}
	byID := map[string]model.TaskState{}
	for _, task := range run.Tasks {
		byID[task.ID] = task
	}
	if byID["boom"].Status != "failed" || byID["after"].Status != "skipped" {
		t.Fatalf("unexpected tasks: %+v", run.Tasks)
	}
	if run.Error == "" {
		t.Fatal("expected run error")
	}
}

func TestEngineRecoverRunningRun(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "slow",
		Name: "Slow",
		Tasks: []model.TaskSpec{{ID: "a", Type: "python", Code: "result = {'ok': True}"}},
	}
	order, _ := dag.Order(spec)
	if _, err := st.CreateRun("run-1", "slow", nil, spec, order); err != nil {
		t.Fatal(err)
	}
	_ = st.StartRun("run-1")
	_ = st.UpdateTask("run-1", "a", "running", nil, "", 0)
	ids, err := eng.Recover()
	if err != nil || len(ids) != 1 {
		t.Fatalf("ids=%v err=%v", ids, err)
	}
	run := waitRun(t, st, "run-1")
	if run.Status != "passed" {
		t.Fatalf("recovered run status=%s", run.Status)
	}
}

func TestEngineRecoverQueuedRun(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "q",
		Name: "Q",
		Tasks: []model.TaskSpec{{ID: "a", Type: "sql", Query: "SELECT 1"}},
	}
	order, _ := dag.Order(spec)
	if _, err := st.CreateRun("run-1", "q", nil, spec, order); err != nil {
		t.Fatal(err)
	}
	if _, err := eng.Recover(); err != nil {
		t.Fatal(err)
	}
	if run := waitRun(t, st, "run-1"); run.Status != "passed" {
		t.Fatalf("status=%s", run.Status)
	}
}

func TestEngineRetainsPassedTasksOnRecovery(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "partial",
		Name: "Partial",
		Tasks: []model.TaskSpec{
			{ID: "a", Type: "sql", Query: "CREATE TABLE keep (v INTEGER); INSERT INTO keep VALUES (1)"},
			{ID: "b", Type: "python", DependsOn: []string{"a"}, Code: "db.execute('CREATE TABLE IF NOT EXISTS second (v INTEGER)')\nresult = {'ok': True}"},
		},
	}
	order, _ := dag.Order(spec)
	if _, err := st.CreateRun("run-1", "partial", nil, spec, order); err != nil {
		t.Fatal(err)
	}
	_ = st.StartRun("run-1")
	_ = st.UpdateTask("run-1", "a", "passed", map[string]any{"type": "result"}, "", 1)
	_ = st.UpdateTask("run-1", "b", "running", nil, "", 0)
	if _, err := eng.Recover(); err != nil {
		t.Fatal(err)
	}
	run := waitRun(t, st, "run-1")
	if run.Status != "passed" {
		t.Fatalf("status=%s", run.Status)
	}
	if run.Tasks[0].Output == nil || run.Tasks[1].Status != "passed" {
		t.Fatalf("unexpected tasks: %+v", run.Tasks)
	}
	// a was not re-run (its output survived), but b did run.
	if _, err := st.PreviewTable("second"); err != nil {
		t.Fatalf("second task did not execute: %v", err)
	}
}

func TestEngineCancelDuringRun(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "cancel",
		Name: "Cancel",
		Tasks: []model.TaskSpec{
			{ID: "slow", Type: "python", Code: "import time\ntime.sleep(0.6)\nresult = 1"},
			{ID: "next", Type: "sql", DependsOn: []string{"slow"}, Query: "SELECT 1"},
		},
	}
	startPipeline(t, st, eng, spec, "run-1")
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		run, _ := st.GetRun("run-1")
		if run.Status == "running" {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	ok, err := st.CancelRun("run-1")
	if err != nil || !ok {
		t.Fatalf("cancel ok=%v err=%v", ok, err)
	}
	eng.Wait()
	run, err := st.GetRun("run-1")
	if err != nil {
		t.Fatal(err)
	}
	if run.Status != "cancelled" {
		t.Fatalf("status=%s", run.Status)
	}
	if run.Tasks[1].Status != "pending" {
		t.Fatalf("downstream should not run: %+v", run.Tasks[1])
	}
}

func TestEngineDispatchedTask(t *testing.T) {
	eng, st := testEngine(t)
	eng.Worker.WorkingDir, _ = filepath.Abs("../..")
	rec, err := st.CreateDispatchedTask("task-1", "p1", "echo", map[string]any{"x": 1})
	if err != nil {
		t.Fatal(err)
	}
	eng.StartDispatchedTask(rec.ID)
	eng.Wait()
	got, err := st.GetDispatchedTask("task-1")
	if err != nil || got.Status != "passed" || got.Output == nil {
		t.Fatalf("got=%+v err=%v", got, err)
	}
}

func TestEngineDispatchedHandlerFailure(t *testing.T) {
	eng, st := testEngine(t)
	if _, err := st.CreateDispatchedTask("task-1", "p1", "missing_handler", nil); err != nil {
		t.Fatal(err)
	}
	eng.ExecuteDispatchedTask(context.Background(), "task-1")
	got, err := st.GetDispatchedTask("task-1")
	if err != nil || got.Status != "failed" || got.Error == "" {
		t.Fatalf("got=%+v err=%v", got, err)
	}
}

func TestEngineSanityChecksPass(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "checks",
		Name: "Checks",
		Tasks: []model.TaskSpec{
			{ID: "seed", Type: "sql", Query: "CREATE TABLE src (id INTEGER, v REAL); INSERT INTO src VALUES (1, 5), (2, 7)"},
			{ID: "clean", Type: "sql", DependsOn: []string{"seed"}, OutputTable: "clean", Query: "SELECT * FROM src",
				Tests: []string{"not_null(id)", "unique(id)", "v >= 0", "row_count >= 2"}},
		},
	}
	startPipeline(t, st, eng, spec, "run-1")
	run := waitRun(t, st, "run-1")
	if run.Status != "passed" {
		t.Fatalf("status=%s err=%s", run.Status, run.Error)
	}
	if run.Tasks[1].Status != "passed" {
		t.Fatalf("task=%+v", run.Tasks[1])
	}
	out, _ := run.Tasks[1].Output.(map[string]any)
	if out == nil {
		t.Fatalf("no test results in output: %+v", run.Tasks[0].Output)
	}
	results, _ := out["tests"].([]any)
	if len(results) != 4 {
		t.Fatalf("expected 4 test results, got %+v", out["tests"])
	}
}

func TestEngineSanityCheckFailureSkipsDownstream(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "badcheck",
		Name: "BadCheck",
		Tasks: []model.TaskSpec{
			{ID: "seed", Type: "sql", Query: "CREATE TABLE src (id INTEGER); INSERT INTO src VALUES (1), (NULL)"},
			{ID: "dirty", Type: "sql", DependsOn: []string{"seed"}, OutputTable: "dirty", Query: "SELECT * FROM src",
				Tests: []string{"not_null(id)"}},
			{ID: "after", Type: "sql", DependsOn: []string{"dirty"}, Query: "SELECT * FROM dirty"},
		},
	}
	startPipeline(t, st, eng, spec, "run-1")
	run := waitRun(t, st, "run-1")
	if run.Status != "failed" {
		t.Fatalf("status=%s", run.Status)
	}
	if run.Tasks[1].Status != "failed" || !strings.Contains(run.Tasks[1].Error, "sanity check failed") {
		t.Fatalf("task=%+v", run.Tasks[1])
	}
	if run.Tasks[2].Status != "skipped" {
		t.Fatalf("downstream should be skipped: %+v", run.Tasks[2])
	}
}

func TestEngineIndependentBranchStillRuns(t *testing.T) {
	eng, st := testEngine(t)
	spec := model.PipelineSpec{
		ID:   "branch",
		Name: "Branch",
		Tasks: []model.TaskSpec{
			{ID: "boom", Type: "python", Code: "raise RuntimeError('boom')"},
			{ID: "skipme", Type: "sql", DependsOn: []string{"boom"}, Query: "SELECT 1"},
			{ID: "independent", Type: "sql", Query: "SELECT 2 AS n"},
		},
	}
	startPipeline(t, st, eng, spec, "run-1")
	run := waitRun(t, st, "run-1")
	byID := map[string]model.TaskState{}
	for _, task := range run.Tasks {
		byID[task.ID] = task
	}
	if byID["independent"].Status != "passed" || byID["skipme"].Status != "skipped" || run.Status != "failed" {
		t.Fatalf("unexpected: %+v", run.Tasks)
	}
}
