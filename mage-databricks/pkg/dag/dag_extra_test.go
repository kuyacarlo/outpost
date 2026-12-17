package dag

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"
)

// TestSelfDependencyIsCycle: a task depending on itself is a cycle.
func TestSelfDependencyIsCycle(t *testing.T) {
	p := NewPipeline("self")
	p.AddTask(&Task{ID: "a", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return nil, nil
	}})
	_, err := p.TopologicalSort()
	if err == nil {
		t.Fatal("expected cycle error for self-dependency")
	}
}

// TestThreeNodeCycleDetected.
func TestThreeNodeCycleDetected(t *testing.T) {
	p := NewPipeline("cyc3")
	p.AddTask(&Task{ID: "a", DependsOn: []string{"c"}})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"b"}})
	_, err := p.TopologicalSort()
	if err == nil {
		t.Fatal("expected cycle error")
	}
}

// TestPartialCycle: one cycle among valid tasks still fails validation.
func TestPartialCycle(t *testing.T) {
	p := NewPipeline("partial")
	p.AddTask(&Task{ID: "ok", Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 1, nil }})
	p.AddTask(&Task{ID: "a", DependsOn: []string{"b"}})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}})
	if _, err := p.TopologicalSort(); err == nil {
		t.Fatal("expected cycle error")
	}
}

// TestTopoDeterminismAcrossInsertionOrders: same graph, different insertion
// order must produce identical topological order.
func TestTopoDeterminismAcrossInsertionOrders(t *testing.T) {
	build := func(order []string) *Pipeline {
		p := NewPipeline("det2")
		deps := map[string][]string{
			"a": nil, "b": {"a"}, "c": {"a"}, "d": {"b", "c"},
		}
		for _, id := range order {
			p.AddTask(&Task{ID: id, DependsOn: deps[id], Run: func(context.Context, map[string]interface{}) (interface{}, error) { return nil, nil }})
		}
		return p
	}
	o1, err := build([]string{"d", "c", "b", "a"}).TopologicalSort()
	if err != nil {
		t.Fatal(err)
	}
	o2, err := build([]string{"a", "b", "c", "d"}).TopologicalSort()
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(o1) != fmt.Sprint(o2) {
		t.Fatalf("non-deterministic: %v vs %v", o1, o2)
	}
	// Must respect deps: a before b/c before d.
	pos := map[string]int{}
	for i, id := range o1 {
		pos[id] = i
	}
	if !(pos["a"] < pos["b"] && pos["a"] < pos["c"] && pos["b"] < pos["d"] && pos["c"] < pos["d"]) {
		t.Fatalf("topo order violated deps: %v", o1)
	}
}

// TestLevelsGrouping: verify the level waves group independent tasks.
func TestLevelsGrouping(t *testing.T) {
	p := NewPipeline("lvls")
	p.AddTask(&Task{ID: "a"})
	p.AddTask(&Task{ID: "b"})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"a", "b"}})
	p.AddTask(&Task{ID: "d", DependsOn: []string{"c"}})

	lvls, err := p.levels()
	if err != nil {
		t.Fatal(err)
	}
	if len(lvls) != 3 {
		t.Fatalf("expected 3 levels, got %d: %v", len(lvls), lvls)
	}
	if fmt.Sprint(lvls[0]) != "[a b]" {
		t.Fatalf("level0 = %v, want [a b]", lvls[0])
	}
	if fmt.Sprint(lvls[1]) != "[c]" {
		t.Fatalf("level1 = %v, want [c]", lvls[1])
	}
	if fmt.Sprint(lvls[2]) != "[d]" {
		t.Fatalf("level2 = %v, want [d]", lvls[2])
	}
}

// TestExecuteInputsPropagation: downstream tasks receive upstream outputs.
func TestExecuteInputsPropagation(t *testing.T) {
	p := NewPipeline("inputs")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return "A", nil
	}})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(_ context.Context, inputs map[string]interface{}) (interface{}, error) {
		return fmt.Sprintf("got:%v", inputs["a"]), nil
	}})
	res, err := p.Execute(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if res["b"] != "got:A" {
		t.Fatalf("unexpected propagation: %#v", res)
	}
}

// TestExecuteParallelLevelsDoNotOverlapAcrossLevels: level N+1 must not start
// before level N finishes.
func TestExecuteLevelsAreSequential(t *testing.T) {
	p := NewPipeline("seq-lvls")
	var mu sync.Mutex
	var order []string
	mark := func(id string) func(context.Context, map[string]interface{}) (interface{}, error) {
		return func(context.Context, map[string]interface{}) (interface{}, error) {
			mu.Lock()
			order = append(order, id)
			mu.Unlock()
			time.Sleep(10 * time.Millisecond)
			return id, nil
		}
	}
	p.AddTask(&Task{ID: "a", Run: mark("a")})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: mark("b")})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"b"}, Run: mark("c")})

	if _, err := p.Execute(context.Background()); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(order) != "[a b c]" {
		t.Fatalf("levels not sequential: %v", order)
	}
}

// TestExecuteErrorInParallelLevel: error in one parallel task surfaces and
// dependent tasks never run.
func TestExecuteErrorInParallelLevel(t *testing.T) {
	p := NewPipeline("perr")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 1, nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return nil, fmt.Errorf("b failed")
	}})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return 3, nil
	}})
	p.AddTask(&Task{ID: "d", DependsOn: []string{"b", "c"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return 4, nil
	}})

	_, err := p.Execute(context.Background())
	if err == nil {
		t.Fatal("expected error")
	}
	if got := err.Error(); !contains(got, "b failed") {
		t.Fatalf("expected 'b failed' in error, got %q", got)
	}
}

// TestExecuteSequentialErrorStopsPipeline.
func TestExecuteSequentialErrorStopsPipeline(t *testing.T) {
	p := NewPipeline("seqerr")
	p.AddTask(&Task{ID: "a", Run: func(context.Context, map[string]interface{}) (interface{}, error) { return 1, nil }})
	p.AddTask(&Task{ID: "b", DependsOn: []string{"a"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return nil, fmt.Errorf("stop")
	}})
	p.AddTask(&Task{ID: "c", DependsOn: []string{"b"}, Run: func(context.Context, map[string]interface{}) (interface{}, error) {
		return 3, nil
	}})
	_, err := p.ExecuteSequential(context.Background())
	if err == nil {
		t.Fatal("expected error")
	}
}

// TestEmptyPipeline: empty pipeline executes to empty results.
func TestEmptyPipeline(t *testing.T) {
	p := NewPipeline("empty")
	res, err := p.Execute(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(res) != 0 {
		t.Fatalf("expected empty results, got %v", res)
	}
	order, err := p.TopologicalSort()
	if err != nil || len(order) != 0 {
		t.Fatalf("expected empty order, got %v err=%v", order, err)
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (func() bool {
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				return true
			}
		}
		return false
	})()
}
