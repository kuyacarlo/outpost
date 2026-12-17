package dag

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"
)

func TestTopologicalSortSimple(t *testing.T) {
	p := NewPipeline("test")
	p.AddTask(&Task{ID: "a", DependsOn: nil, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 1, nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 2, nil }})

	order, err := p.TopologicalSort()
	if err != nil {
		t.Fatalf("expected nil err, got %v", err)
	}
	if len(order) != 2 || order[0] != "a" || order[1] != "b" {
		t.Fatalf("unexpected order: %#v", order)
	}
}

func TestTopologicalSortCycle(t *testing.T) {
	p := NewPipeline("cycle")
	p.AddTask(&Task{ID: "a", DependsOn: []string{"b"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return nil, nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return nil, nil }})

	_, err := p.TopologicalSort()
	if err == nil {
		t.Fatalf("expected err")
	}
}

func TestTopologicalSortMissingDep(t *testing.T) {
	p := NewPipeline("missing")
	p.AddTask(&Task{ID: "a", DependsOn: []string{"ghost"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return nil, nil }})
	_, err := p.TopologicalSort()
	if err == nil {
		t.Fatal("expected error for missing dependency")
	}
}

func TestTopologicalSortDeterministic(t *testing.T) {
	p := NewPipeline("det")
	for _, id := range []string{"c", "a", "b"} {
		p.AddTask(&Task{ID: id, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return nil, nil }})
	}
	o1, _ := p.TopologicalSort()
	o2, _ := p.TopologicalSort()
	if fmt.Sprint(o1) != fmt.Sprint(o2) {
		t.Fatalf("non-deterministic order: %v vs %v", o1, o2)
	}
	// Sorted since no deps.
	if o1[0] != "a" || o1[1] != "b" || o1[2] != "c" {
		t.Fatalf("expected sorted order, got %v", o1)
	}
}

func TestExecute(t *testing.T) {
	p := NewPipeline("exec")
	p.AddTask(&Task{ID: "a", DependsOn: nil, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return "hello", nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) { return "world", nil }})

	res, err := p.Execute(context.Background())
	if err != nil {
		t.Fatalf("expected nil err, got %v", err)
	}
	if res["a"] != "hello" || res["b"] != "world" {
		t.Fatalf("unexpected results: %#v", res)
	}
}

func TestExecuteParallelLevels(t *testing.T) {
	// Diamond: a -> {b, c} -> d. b and c should overlap.
	p := NewPipeline("parallel")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return "a", nil
	}})
	var mu sync.Mutex
	active := 0
	maxActive := 0
	mark := func() {
		mu.Lock()
		active++
		if active > maxActive {
			maxActive = active
		}
		mu.Unlock()
		time.Sleep(30 * time.Millisecond)
		mu.Lock()
		active--
		mu.Unlock()
	}
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		mark()
		return "b", nil
	}})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		mark()
		return "c", nil
	}})
	p.AddTask(&Task{ID: "d", DependsOn: []string{"b", "c"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return "d", nil
	}})

	res, err := p.Execute(context.Background())
	if err != nil {
		t.Fatalf("execute failed: %v", err)
	}
	if len(res) != 4 {
		t.Fatalf("expected 4 results, got %d", len(res))
	}
	if maxActive < 2 {
		t.Fatalf("expected b and c to run concurrently, maxActive=%d", maxActive)
	}
}

func TestExecuteSequentialStillWorks(t *testing.T) {
	p := NewPipeline("seq")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 1, nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return 2, nil
	}})
	res, err := p.ExecuteSequential(context.Background())
	if err != nil {
		t.Fatalf("seq execute failed: %v", err)
	}
	if res["a"] != 1 || res["b"] != 2 {
		t.Fatalf("unexpected: %#v", res)
	}
}

func TestExecuteErrorPropagation(t *testing.T) {
	p := NewPipeline("err")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return nil, fmt.Errorf("boom")
	}})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return "never", nil
	}})
	_, err := p.Execute(context.Background())
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestExecuteContextCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	p := NewPipeline("cancel")
	p.AddTask(&Task{ID: "a", Run: func(ctx context.Context, _ map[string]interface{}) (interface{}, error) {
		cancel()
		return nil, ctx.Err()
	}})
	_, err := p.Execute(ctx)
	if err == nil {
		t.Fatal("expected context error")
	}
}
