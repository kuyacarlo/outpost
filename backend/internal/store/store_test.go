package store

import (
	"database/sql"
	"errors"
	"path/filepath"
	"testing"

	"outpost/backend/internal/model"
)

func openTestStore(t *testing.T) *Store {
	t.Helper()
	st, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	return st
}

func sampleSpec() model.PipelineSpec {
	return model.PipelineSpec{
		ID:   "p1",
		Name: "Pipeline one",
		Tasks: []model.TaskSpec{
			{ID: "a", Type: "sql", Query: "SELECT 1"},
			{ID: "b", Type: "python", Code: "result = 2", DependsOn: []string{"a"}},
		},
	}
}

func TestOpenRequiresPath(t *testing.T) {
	if _, err := Open(""); err == nil {
		t.Fatal("expected error for empty path")
	}
}

func TestOpenCreatesParentDirectory(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "nested", "dir", "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if st.Path() == "" || st.DB() == nil {
		t.Fatal("store not initialized")
	}
}

func TestUpsertCreatesPipeline(t *testing.T) {
	st := openTestStore(t)
	p, created, err := st.UpsertPipeline(sampleSpec())
	if err != nil {
		t.Fatal(err)
	}
	if !created || p.ID != "p1" || p.CreatedAt == "" || p.UpdatedAt == "" || len(p.Tasks) != 2 {
		t.Fatalf("unexpected pipeline: %+v created=%v", p, created)
	}
}

func TestUpsertReplacesPipeline(t *testing.T) {
	st := openTestStore(t)
	first, _, err := st.UpsertPipeline(sampleSpec())
	if err != nil {
		t.Fatal(err)
	}
	updated := sampleSpec()
	updated.Name = "Updated name"
	second, created, err := st.UpsertPipeline(updated)
	if err != nil {
		t.Fatal(err)
	}
	if created {
		t.Fatal("replacement should not be created")
	}
	if second.Name != "Updated name" || second.CreatedAt != first.CreatedAt {
		t.Fatalf("replacement wrong: %+v", second)
	}
	got, err := st.GetPipeline("p1")
	if err != nil || got.Name != "Updated name" {
		t.Fatalf("get after replace: %+v err=%v", got, err)
	}
}

func TestGetPipelineMissing(t *testing.T) {
	st := openTestStore(t)
	_, err := st.GetPipeline("nope")
	if err == nil {
		t.Fatal("expected missing error")
	}
}

func TestListPipelinesReturnsAll(t *testing.T) {
	st := openTestStore(t)
	for _, id := range []string{"one", "two"} {
		spec := sampleSpec()
		spec.ID = id
		if _, _, err := st.UpsertPipeline(spec); err != nil {
			t.Fatal(err)
		}
	}
	list, err := st.ListPipelines()
	if err != nil || len(list) != 2 {
		t.Fatalf("list=%v err=%v", list, err)
	}
}

func TestDeletePipeline(t *testing.T) {
	st := openTestStore(t)
	if _, _, err := st.UpsertPipeline(sampleSpec()); err != nil {
		t.Fatal(err)
	}
	ok, err := st.DeletePipeline("p1")
	if err != nil || !ok {
		t.Fatalf("delete ok=%v err=%v", ok, err)
	}
	ok, err = st.DeletePipeline("p1")
	if err != nil || ok {
		t.Fatalf("second delete ok=%v err=%v", ok, err)
	}
}

func TestCreateAndGetRun(t *testing.T) {
	st := openTestStore(t)
	spec := sampleSpec()
	run, err := st.CreateRun("run-1", "p1", map[string]any{"week": 1}, spec, []string{"a", "b"})
	if err != nil {
		t.Fatal(err)
	}
	if run.Status != "queued" || len(run.Tasks) != 2 || run.Tasks[0].Status != "pending" {
		t.Fatalf("unexpected run: %+v", run)
	}
	if run.Payload["week"].(float64) != 1 {
		t.Fatalf("payload lost: %v", run.Payload)
	}
	again, err := st.GetRun("run-1")
	if err != nil || again.PipelineID != "p1" || len(again.Spec.Tasks) != 2 {
		t.Fatalf("get run: %+v err=%v", again, err)
	}
}

func TestListRunsNewestFirst(t *testing.T) {
	st := openTestStore(t)
	spec := sampleSpec()
	for _, id := range []string{"run-1", "run-2"} {
		if _, err := st.CreateRun(id, "p1", nil, spec, []string{"a", "b"}); err != nil {
			t.Fatal(err)
		}
	}
	runs, err := st.ListRuns(10)
	if err != nil || len(runs) != 2 || runs[0].ID != "run-2" {
		t.Fatalf("runs=%+v err=%v", runs, err)
	}
	limited, err := st.ListRuns(1)
	if err != nil || len(limited) != 1 {
		t.Fatalf("limited=%d err=%v", len(limited), err)
	}
}

func TestUpdateTaskAndFinishRun(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.CreateRun("run-1", "p1", nil, sampleSpec(), []string{"a", "b"}); err != nil {
		t.Fatal(err)
	}
	if err := st.StartRun("run-1"); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateTask("run-1", "a", "passed", map[string]any{"rows": 1}, "", 3); err != nil {
		t.Fatal(err)
	}
	if err := st.FinishRun("run-1", "passed", "", 9); err != nil {
		t.Fatal(err)
	}
	run, err := st.GetRun("run-1")
	if err != nil {
		t.Fatal(err)
	}
	if run.Status != "passed" || run.Tasks[0].Status != "passed" || run.Tasks[0].Output == nil || run.DurationMS != 9 {
		t.Fatalf("unexpected run: %+v", run)
	}
}

func TestCancelRunStates(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.CreateRun("run-1", "p1", nil, sampleSpec(), []string{"a", "b"}); err != nil {
		t.Fatal(err)
	}
	ok, err := st.CancelRun("run-1")
	if err != nil || !ok {
		t.Fatalf("cancel queued ok=%v err=%v", ok, err)
	}
	ok, err = st.CancelRun("run-1")
	if err != nil || ok {
		t.Fatalf("cancel terminal ok=%v err=%v", ok, err)
	}
	if _, err := st.CancelRun("missing"); err == nil {
		t.Fatal("expected missing error")
	}
}

func TestRecoverIncompleteRuns(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.CreateRun("run-1", "p1", nil, sampleSpec(), []string{"a", "b"}); err != nil {
		t.Fatal(err)
	}
	_ = st.StartRun("run-1")
	_ = st.UpdateTask("run-1", "a", "passed", nil, "", 1)
	_ = st.UpdateTask("run-1", "b", "running", nil, "", 0)
	ids, err := st.RecoverIncompleteRuns()
	if err != nil || len(ids) != 1 || ids[0] != "run-1" {
		t.Fatalf("ids=%v err=%v", ids, err)
	}
	run, err := st.GetRun("run-1")
	if err != nil {
		t.Fatal(err)
	}
	if run.Status != "queued" || run.Tasks[0].Status != "passed" || run.Tasks[1].Status != "pending" {
		t.Fatalf("unexpected recovered run: %+v", run)
	}
}

func TestListTablesExcludesInternalTables(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.DB().Exec(`CREATE TABLE user_data (v TEXT); CREATE TABLE pipeline_hidden (v TEXT); INSERT INTO user_data VALUES ('a');`); err != nil {
		t.Fatal(err)
	}
	tables, err := st.ListTables()
	if err != nil || len(tables) != 1 || tables[0].Name != "user_data" || tables[0].Rows != 1 {
		t.Fatalf("tables=%+v err=%v", tables, err)
	}
}

func TestPreviewTable(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.DB().Exec(`CREATE TABLE "my.table" (id INTEGER, name TEXT); INSERT INTO "my.table" VALUES (1, 'a'), (2, 'b');`); err != nil {
		t.Fatal(err)
	}
	preview, err := st.PreviewTable("my.table")
	if err != nil {
		t.Fatal(err)
	}
	if preview.RowCount != 2 || len(preview.Columns) != 2 || preview.Columns[0].Name != "id" || len(preview.Rows) != 2 {
		t.Fatalf("unexpected preview: %+v", preview)
	}
}

func TestPreviewTableMissing(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.PreviewTable("nope"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected no rows, got %v", err)
	}
}

func TestDispatchedTaskLifecycle(t *testing.T) {
	st := openTestStore(t)
	rec, err := st.CreateDispatchedTask("task-1", "p1", "echo", map[string]any{"x": 1})
	if err != nil || rec.Status != "queued" {
		t.Fatalf("rec=%+v err=%v", rec, err)
	}
	if err := st.UpdateDispatchedTask("task-1", "passed", map[string]any{"ok": true}, ""); err != nil {
		t.Fatal(err)
	}
	got, err := st.GetDispatchedTask("task-1")
	if err != nil || got.Status != "passed" || got.FinishedAt == "" {
		t.Fatalf("got=%+v err=%v", got, err)
	}
}

func TestCancelDispatchedTask(t *testing.T) {
	st := openTestStore(t)
	if _, err := st.CreateDispatchedTask("task-1", "p1", "echo", nil); err != nil {
		t.Fatal(err)
	}
	ok, err := st.CancelDispatchedTask("task-1")
	if err != nil || !ok {
		t.Fatalf("ok=%v err=%v", ok, err)
	}
	ok, err = st.CancelDispatchedTask("task-1")
	if err != nil || ok {
		t.Fatalf("second cancel ok=%v err=%v", ok, err)
	}
}
