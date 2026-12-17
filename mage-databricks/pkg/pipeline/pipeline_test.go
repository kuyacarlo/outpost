package pipeline

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/kuyacarlo/mage-databricks/pkg/dag"
	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
)

func TestRegistryRegisterGet(t *testing.T) {
	r := NewRegistry()
	p := dag.NewPipeline("p1")
	r.Register("p1", p)
	got, ok := r.Get("p1")
	if !ok || got != p {
		t.Fatal("register/get failed")
	}
	if _, ok := r.Get("nope"); ok {
		t.Error("unexpected hit for unknown pipeline")
	}
}

func TestExecutor_DAGPipeline(t *testing.T) {
	p := dag.NewPipeline("demo")
	p.AddTask(&dag.Task{ID: "extract", Run: func(ctx context.Context, in map[string]interface{}) (interface{}, error) {
		return "raw-data", nil
	}})
	p.AddTask(&dag.Task{ID: "load", DependsOn: []string{"extract"}, Run: func(ctx context.Context, in map[string]interface{}) (interface{}, error) {
		return map[string]interface{}{"loaded": in["extract"]}, nil
	}})

	reg := NewRegistry()
	reg.Register("demo", p)
	exec := &Executor{Registry: reg}

	rec := &gateway.TaskRecord{ID: "t1", PipelineID: "demo", TaskName: "load"}
	out, err := exec.Execute(context.Background(), rec)
	if err != nil {
		t.Fatal(err)
	}
	m, ok := out.(map[string]any)
	if !ok {
		t.Fatalf("unexpected output type %T", out)
	}
	outputs, ok := m["outputs"].(map[string]interface{})
	if !ok {
		t.Fatalf("outputs missing: %v", m)
	}
	if outputs["extract"] != "raw-data" {
		t.Errorf("extract output wrong: %v", outputs)
	}
}

func TestExecutor_FallbackAndUnknown(t *testing.T) {
	reg := NewRegistry()
	exec := &Executor{Registry: reg, Fallback: gateway.ExecutorFunc(func(ctx context.Context, rec *gateway.TaskRecord) (any, error) {
		return "fallback-out", nil
	})}

	out, err := exec.Execute(context.Background(), &gateway.TaskRecord{PipelineID: "other", TaskName: "x"})
	if err != nil || out != "fallback-out" {
		t.Fatalf("fallback failed: %v %v", out, err)
	}

	execNoFallback := &Executor{Registry: reg}
	if _, err := execNoFallback.Execute(context.Background(), &gateway.TaskRecord{PipelineID: "other", TaskName: "x"}); err == nil {
		t.Error("expected error for unknown pipeline without fallback")
	}
}

func TestBuildFromSpec_AndGatewayWorker(t *testing.T) {
	spec := Spec{
		Name: "specpipe",
		Tasks: []TaskSpec{
			{ID: "a", Handler: "handler_a"},
			{ID: "b", Handler: "handler_b", DependsOn: []string{"a"}},
		},
	}
	calls := map[string]int{}
	worker := func(ctx context.Context, handler string, inputs map[string]interface{}, payload map[string]any) (interface{}, error) {
		calls[handler]++
		if handler == "handler_b" {
			return map[string]interface{}{"saw": inputs["a"]}, nil
		}
		return "A", nil
	}
	p, err := BuildFromSpec(spec, worker)
	if err != nil {
		t.Fatal(err)
	}
	reg := NewRegistry()
	reg.Register("specpipe", p)
	exec := &Executor{Registry: reg}

	rec := &gateway.TaskRecord{PipelineID: "specpipe", TaskName: "b"}
	out, err := exec.Execute(context.Background(), rec)
	if err != nil {
		t.Fatal(err)
	}
	if calls["handler_a"] != 1 || calls["handler_b"] != 1 {
		t.Errorf("handlers not called once each: %v", calls)
	}
	_ = out
}

func TestLoadSpec(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "pipe.json")
	content := `{"name":"x","tasks":[{"id":"t1","handler":"h"}]}`
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
	spec, err := LoadSpec(path)
	if err != nil {
		t.Fatal(err)
	}
	if spec.Name != "x" || len(spec.Tasks) != 1 || spec.Tasks[0].Handler != "h" {
		t.Errorf("bad spec: %+v", spec)
	}

	// invalid json
	bad := filepath.Join(dir, "bad.json")
	os.WriteFile(bad, []byte("{"), 0644)
	if _, err := LoadSpec(bad); err == nil {
		t.Error("expected parse error")
	}
}

func TestGatewayWorker_PayloadMerge(t *testing.T) {
	var gotRec *gateway.TaskRecord
	fakeExec := gateway.ExecutorFunc(func(ctx context.Context, rec *gateway.TaskRecord) (any, error) {
		gotRec = rec
		return "ok", nil
	})
	wf := GatewayWorker(fakeExec)
	out, err := wf(context.Background(), "handler", map[string]interface{}{"up": 1}, map[string]any{"k": "v"})
	if err != nil || out != "ok" {
		t.Fatalf("worker failed: %v %v", out, err)
	}
	if gotRec.TaskName != "handler" {
		t.Errorf("task name: %q", gotRec.TaskName)
	}
	inputs, ok := gotRec.Payload["inputs"].(map[string]interface{})
	if !ok || inputs["up"] != 1 {
		t.Errorf("inputs not merged: %v", gotRec.Payload)
	}
	if gotRec.Payload["k"] != "v" {
		t.Errorf("payload lost: %v", gotRec.Payload)
	}
}

func TestSpecJSONRoundTrip(t *testing.T) {
	spec := Spec{Name: "n", Tasks: []TaskSpec{{ID: "t", Handler: "h", DependsOn: []string{"u"}}}}
	data, _ := json.Marshal(spec)
	var back Spec
	if err := json.Unmarshal(data, &back); err != nil {
		t.Fatal(err)
	}
	if back.Tasks[0].DependsOn[0] != "u" {
		t.Error("depends_on lost")
	}
}
