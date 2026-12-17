package gateway

import (
	"path/filepath"
	"testing"
	"time"
)

func TestSQLiteTaskQueue_PushPopLen(t *testing.T) {
	q, err := NewSQLiteTaskQueue(filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer q.Close()

	if q.Len() != 0 {
		t.Fatalf("expected empty queue, got %d", q.Len())
	}

	tasks := []TaskDispatchPayload{
		{PipelineID: "p1", TaskName: "a", Payload: map[string]any{"n": 1}},
		{PipelineID: "p1", TaskName: "b", Payload: map[string]any{"n": 2}},
		{PipelineID: "p2", TaskName: "c"},
	}
	for _, task := range tasks {
		if err := q.Push(task); err != nil {
			t.Fatal(err)
		}
	}
	if q.Len() != 3 {
		t.Fatalf("expected 3 queued, got %d", q.Len())
	}

	// FIFO order preserved.
	for i, want := range tasks {
		got, err := q.Pop()
		if err != nil {
			t.Fatal(err)
		}
		if got == nil {
			t.Fatalf("pop %d returned nil", i)
		}
		if got.PipelineID != want.PipelineID || got.TaskName != want.TaskName {
			t.Errorf("pop %d = %s/%s, want %s/%s", i, got.PipelineID, got.TaskName, want.PipelineID, want.TaskName)
		}
		if got.CreatedAt.IsZero() {
			t.Error("CreatedAt not set on pop")
		}
	}

	got, err := q.Pop()
	if err != nil || got != nil {
		t.Fatalf("expected nil pop on empty queue, got %v, %v", got, err)
	}
	if q.Len() != 0 {
		t.Fatalf("expected empty after pops, got %d", q.Len())
	}
}

func TestSQLiteTaskQueue_DurableAcrossReopen(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "q.db")

	q1, err := NewSQLiteTaskQueue(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := q1.Push(TaskDispatchPayload{PipelineID: "p", TaskName: "t"}); err != nil {
		t.Fatal(err)
	}
	q1.Close()

	// Reopen: task survives.
	q2, err := NewSQLiteTaskQueue(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer q2.Close()
	if q2.Len() != 1 {
		t.Fatalf("expected 1 persisted task, got %d", q2.Len())
	}
	got, err := q2.Pop()
	if err != nil || got == nil {
		t.Fatalf("pop after reopen failed: %v %v", got, err)
	}
	if got.TaskName != "t" {
		t.Errorf("got task %q", got.TaskName)
	}
}

func TestSQLiteTaskQueue_PayloadRoundTrip(t *testing.T) {
	q, err := NewSQLiteTaskQueue(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer q.Close()

	in := TaskDispatchPayload{
		PipelineID: "pipe",
		TaskName:   "task",
		Payload:    map[string]any{"key": "value", "n": float64(42)},
		CreatedAt:  time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
	}
	if err := q.Push(in); err != nil {
		t.Fatal(err)
	}
	out, err := q.Pop()
	if err != nil || out == nil {
		t.Fatalf("pop failed: %v", err)
	}
	if out.Payload["key"] != "value" {
		t.Errorf("payload lost: %v", out.Payload)
	}
}
