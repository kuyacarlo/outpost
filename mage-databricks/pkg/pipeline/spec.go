package pipeline

import (
	"context"
	"encoding/json"
	"fmt"
	"os"

	"github.com/kuyacarlo/mage-databricks/pkg/dag"
	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
)

// Spec is the JSON-serializable description of a pipeline DAG.
// Each task names a Python worker handler; `depends_on` lists upstream task
// IDs whose outputs are passed to the handler as `inputs`.
type Spec struct {
	Name  string     `json:"name"`
	Tasks []TaskSpec `json:"tasks"`
}

// TaskSpec describes one node in a Spec.
type TaskSpec struct {
	ID        string   `json:"id"`
	Handler   string   `json:"handler"`
	DependsOn []string `json:"depends_on,omitempty"`
}

// WorkerFunc executes one task node. Typically backed by gateway.TaskExecutor
// pointed at the Python worker, with task_name = handler.
type WorkerFunc func(ctx context.Context, handler string, inputs map[string]interface{}, payload map[string]any) (interface{}, error)

// BuildFromSpec converts a JSON spec into a dag.Pipeline whose task nodes
// call worker for their handler.
func BuildFromSpec(spec Spec, worker WorkerFunc) (*dag.Pipeline, error) {
	if spec.Name == "" {
		return nil, fmt.Errorf("pipeline spec requires name")
	}
	p := dag.NewPipeline(spec.Name)
	for _, ts := range spec.Tasks {
		ts := ts
		p.AddTask(&dag.Task{
			ID:        ts.ID,
			DependsOn: ts.DependsOn,
			Run: func(ctx context.Context, inputs map[string]interface{}) (interface{}, error) {
				return worker(ctx, ts.Handler, inputs, nil)
			},
		})
	}
	if _, err := p.TopologicalSort(); err != nil {
		return nil, err
	}
	return p, nil
}

// LoadSpec reads a pipeline spec from a JSON file.
func LoadSpec(path string) (Spec, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Spec{}, err
	}
	var spec Spec
	if err := json.Unmarshal(data, &spec); err != nil {
		return Spec{}, fmt.Errorf("parse pipeline spec %s: %w", path, err)
	}
	return spec, nil
}

// GatewayWorker adapts a gateway.TaskExecutor into a WorkerFunc: the node's
// inputs are merged into the payload under "inputs" so Python handlers can
// consume upstream outputs without a protocol change.
func GatewayWorker(exec gateway.TaskExecutor) WorkerFunc {
	return func(ctx context.Context, handler string, inputs map[string]interface{}, payload map[string]any) (interface{}, error) {
		p := map[string]any{}
		for k, v := range payload {
			p[k] = v
		}
		if len(inputs) > 0 {
			p["inputs"] = inputs
		}
		rec := &gateway.TaskRecord{
			PipelineID: "dag-node",
			TaskName:   handler,
			Payload:    p,
		}
		return exec.Execute(ctx, rec)
	}
}
