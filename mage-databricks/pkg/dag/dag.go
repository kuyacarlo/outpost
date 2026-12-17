package dag

import (
	"context"
	"fmt"
	"sort"
	"sync"
)

type TaskFunc func(ctx context.Context, inputs map[string]interface{}) (interface{}, error)

type Task struct {
	ID        string
	DependsOn []string
	Run       TaskFunc
}

type Pipeline struct {
	Name  string
	Tasks map[string]*Task
}

func NewPipeline(name string) *Pipeline {
	return &Pipeline{
		Name:  name,
		Tasks: make(map[string]*Task),
	}
}

func (p *Pipeline) AddTask(t *Task) {
	p.Tasks[t.ID] = t
}

// validate checks that every dependency exists and that the graph is acyclic.
func (p *Pipeline) validate() error {
	inDegree := make(map[string]int, len(p.Tasks))
	adj := make(map[string][]string, len(p.Tasks))

	for id := range p.Tasks {
		inDegree[id] = 0
		adj[id] = nil
	}

	for id, task := range p.Tasks {
		for _, dep := range task.DependsOn {
			if _, exists := p.Tasks[dep]; !exists {
				return fmt.Errorf("dependency '%s' of task '%s' not found", dep, id)
			}
			adj[dep] = append(adj[dep], id)
			inDegree[id]++
		}
	}

	// Kahn's algorithm; deterministic order via sorted queue.
	var queue []string
	for id, deg := range inDegree {
		if deg == 0 {
			queue = append(queue, id)
		}
	}
	sort.Strings(queue)

	visited := 0
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		visited++
		sort.Strings(adj[curr])
		for _, neighbor := range adj[curr] {
			inDegree[neighbor]--
			if inDegree[neighbor] == 0 {
				queue = append(queue, neighbor)
				sort.Strings(queue)
			}
		}
	}

	if visited != len(p.Tasks) {
		return fmt.Errorf("cyclic dependency detected in pipeline '%s'", p.Name)
	}
	return nil
}

func (p *Pipeline) TopologicalSort() ([]string, error) {
	if err := p.validate(); err != nil {
		return nil, err
	}
	// Re-run Kahn to produce the order (validate already proved acyclic).
	inDegree := make(map[string]int, len(p.Tasks))
	adj := make(map[string][]string, len(p.Tasks))
	for id := range p.Tasks {
		inDegree[id] = 0
	}
	for id, task := range p.Tasks {
		for _, dep := range task.DependsOn {
			adj[dep] = append(adj[dep], id)
			inDegree[id]++
		}
	}
	var queue []string
	for id, deg := range inDegree {
		if deg == 0 {
			queue = append(queue, id)
		}
	}
	sort.Strings(queue)
	var order []string
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		order = append(order, curr)
		for _, neighbor := range adj[curr] {
			inDegree[neighbor]--
			if inDegree[neighbor] == 0 {
				queue = append(queue, neighbor)
				sort.Strings(queue)
			}
		}
	}
	return order, nil
}

// levels groups task IDs into topological "waves": all tasks in a level have
// their dependencies satisfied by earlier levels. Tasks within a level are
// independent and may run concurrently.
func (p *Pipeline) levels() ([][]string, error) {
	if err := p.validate(); err != nil {
		return nil, err
	}
	inDegree := make(map[string]int, len(p.Tasks))
	dependents := make(map[string][]string, len(p.Tasks))
	for id := range p.Tasks {
		inDegree[id] = 0
	}
	for id, task := range p.Tasks {
		for _, dep := range task.DependsOn {
			dependents[dep] = append(dependents[dep], id)
			inDegree[id]++
		}
	}

	var current []string
	for id, deg := range inDegree {
		if deg == 0 {
			current = append(current, id)
		}
	}
	sort.Strings(current)

	var levels [][]string
	for len(current) > 0 {
		levels = append(levels, current)
		var next []string
		for _, id := range current {
			for _, dep := range dependents[id] {
				inDegree[dep]--
				if inDegree[dep] == 0 {
					next = append(next, dep)
				}
			}
		}
		sort.Strings(next)
		current = next
	}
	return levels, nil
}

// Execute runs tasks level by level: tasks within a level run concurrently,
// levels run sequentially. Returns per-task outputs keyed by task ID.
func (p *Pipeline) Execute(ctx context.Context) (map[string]interface{}, error) {
	lvls, err := p.levels()
	if err != nil {
		return nil, err
	}

	results := make(map[string]interface{})
	var resultsMu sync.Mutex

	for _, lvl := range lvls {
		var wg sync.WaitGroup
		errs := make([]error, len(lvl))
		for i, taskID := range lvl {
			task := p.Tasks[taskID]
			wg.Add(1)
			go func(i int, task *Task) {
				defer wg.Done()
				inputs := make(map[string]interface{}, len(task.DependsOn))
				resultsMu.Lock()
				for _, dep := range task.DependsOn {
					inputs[dep] = results[dep]
				}
				resultsMu.Unlock()

				out, err := task.Run(ctx, inputs)
				if err != nil {
					errs[i] = fmt.Errorf("task '%s' failed: %w", task.ID, err)
					return
				}
				resultsMu.Lock()
				results[task.ID] = out
				resultsMu.Unlock()
			}(i, task)
		}
		wg.Wait()

		// Surface the first error in deterministic (sorted) order.
		sort.Slice(errs, func(i, j int) bool { return lvl[i] < lvl[j] })
		for _, e := range errs {
			if e != nil {
				return nil, e
			}
		}
	}
	return results, nil
}

// ExecuteSequential preserves the original linear topological order, running
// one task at a time. Useful when tasks are not concurrency-safe.
func (p *Pipeline) ExecuteSequential(ctx context.Context) (map[string]interface{}, error) {
	order, err := p.TopologicalSort()
	if err != nil {
		return nil, err
	}
	results := make(map[string]interface{})
	for _, taskID := range order {
		task := p.Tasks[taskID]
		inputs := make(map[string]interface{}, len(task.DependsOn))
		for _, dep := range task.DependsOn {
			inputs[dep] = results[dep]
		}
		out, err := task.Run(ctx, inputs)
		if err != nil {
			return nil, fmt.Errorf("task '%s' failed: %w", taskID, err)
		}
		results[taskID] = out
	}
	return results, nil
}
