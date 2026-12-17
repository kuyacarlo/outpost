// Package pipeline connects registered DAG pipelines (pkg/dag) to the
// gateway's TaskExecutor interface. A dispatch naming a registered
// pipeline_id executes the whole DAG with dependency ordering and returns
// the per-task outputs; dispatches for unknown pipelines fall through to
// the wrapped executor (typically the Python worker bridge).
package pipeline

import (
	"context"
	"fmt"
	"sync"

	"github.com/kuyacarlo/mage-databricks/pkg/dag"
	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
)

// Registry holds named DAG pipelines available to the gateway.
type Registry struct {
	mu        sync.RWMutex
	pipelines map[string]*dag.Pipeline
}

// NewRegistry returns an empty pipeline registry.
func NewRegistry() *Registry {
	return &Registry{pipelines: make(map[string]*dag.Pipeline)}
}

// Register adds or replaces a pipeline under name.
func (r *Registry) Register(name string, p *dag.Pipeline) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.pipelines[name] = p
}

// Get returns a registered pipeline by name.
func (r *Registry) Get(name string) (*dag.Pipeline, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.pipelines[name]
	return p, ok
}

// Names lists registered pipeline names (sorted not guaranteed).
func (r *Registry) Names() []string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]string, 0, len(r.pipelines))
	for n := range r.pipelines {
		out = append(out, n)
	}
	return out
}

// Executor routes TaskRecords to DAG pipelines when the pipeline_id is
// registered, otherwise delegates to Fallback (may be nil → error).
type Executor struct {
	Registry *Registry
	// Fallback handles dispatches whose pipeline_id is not a registered DAG.
	// Typically a workerexec.WorkerExecutor for Python-handler tasks.
	Fallback gateway.TaskExecutor
}

// Execute implements gateway.TaskExecutor.
func (e *Executor) Execute(ctx context.Context, rec *gateway.TaskRecord) (any, error) {
	if p, ok := e.Registry.Get(rec.PipelineID); ok {
		return e.runDAG(ctx, p, rec)
	}
	if e.Fallback != nil {
		return e.Fallback.Execute(ctx, rec)
	}
	return nil, fmt.Errorf("unknown pipeline %q and no fallback executor", rec.PipelineID)
}

// runDAG executes the pipeline and returns its outputs. When rec.TaskName
// names a task in the DAG, the response highlights that task's output but
// the full results map is still returned (dependencies require upstream
// tasks to run anyway).
func (e *Executor) runDAG(ctx context.Context, p *dag.Pipeline, rec *gateway.TaskRecord) (any, error) {
	if _, ok := p.Tasks[rec.TaskName]; !ok && rec.TaskName != "" {
		return nil, fmt.Errorf("pipeline %q has no task %q", rec.PipelineID, rec.TaskName)
	}
	results, err := p.Execute(ctx)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"pipeline": rec.PipelineID,
		"task":     rec.TaskName,
		"outputs":  results,
	}, nil
}
