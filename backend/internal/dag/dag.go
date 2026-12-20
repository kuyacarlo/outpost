// Package dag validates pipeline graphs and returns execution order.
package dag

import (
	"fmt"
	"regexp"

	"outpost/backend/internal/model"
)

var idPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]*$`)

// Validate checks ids, task fields, dependencies and acyclicity.
func Validate(spec model.PipelineSpec) error {
	if spec.ID == "" {
		return fmt.Errorf("pipeline id is required")
	}
	if !idPattern.MatchString(spec.ID) {
		return fmt.Errorf("pipeline id %q is not slug-safe", spec.ID)
	}
	if spec.Name == "" {
		return fmt.Errorf("pipeline name is required")
	}
	if len(spec.Tasks) == 0 {
		return fmt.Errorf("pipeline must have at least one task")
	}
	seen := make(map[string]bool, len(spec.Tasks))
	for _, t := range spec.Tasks {
		if t.ID == "" {
			return fmt.Errorf("task id is required")
		}
		if !idPattern.MatchString(t.ID) {
			return fmt.Errorf("task id %q is not slug-safe", t.ID)
		}
		if seen[t.ID] {
			return fmt.Errorf("duplicate task id %q", t.ID)
		}
		seen[t.ID] = true
		switch t.Type {
		case "sql":
			if t.Query == "" {
				return fmt.Errorf("task %q: sql query is required", t.ID)
			}
		case "python":
			if t.Code == "" {
				return fmt.Errorf("task %q: python code is required", t.ID)
			}
		case "handler":
			if t.Handler == "" {
				return fmt.Errorf("task %q: handler is required", t.ID)
			}
		default:
			return fmt.Errorf("task %q: unknown type %q", t.ID, t.Type)
		}
		if len(t.Tests) > 0 && t.OutputTable == "" {
			return fmt.Errorf("task %q: tests require output_table", t.ID)
		}
	}
	for _, t := range spec.Tasks {
		for _, dep := range t.DependsOn {
			if dep == t.ID {
				return fmt.Errorf("task %q depends on itself", t.ID)
			}
			if !seen[dep] {
				return fmt.Errorf("task %q depends on unknown task %q", t.ID, dep)
			}
		}
	}
	_, err := Order(spec)
	return err
}

// Order returns a deterministic topological order (task declaration order wins
// among ready nodes). It returns an error when the graph contains a cycle.
func Order(spec model.PipelineSpec) ([]string, error) {
	indegree := make(map[string]int, len(spec.Tasks))
	dependents := make(map[string][]string, len(spec.Tasks))
	for _, t := range spec.Tasks {
		indegree[t.ID] += 0
		for _, dep := range t.DependsOn {
			indegree[t.ID]++
			dependents[dep] = append(dependents[dep], t.ID)
		}
	}
	ordered := make([]string, 0, len(spec.Tasks))
	done := make(map[string]bool, len(spec.Tasks))
	for len(ordered) < len(spec.Tasks) {
		progressed := false
		for _, t := range spec.Tasks {
			if done[t.ID] || indegree[t.ID] > 0 {
				continue
			}
			done[t.ID] = true
			ordered = append(ordered, t.ID)
			for _, dep := range dependents[t.ID] {
				indegree[dep]--
			}
			progressed = true
		}
		if !progressed {
			return nil, fmt.Errorf("pipeline graph contains a cycle")
		}
	}
	return ordered, nil
}

// Downstream returns the transitive dependents of failed, including all tasks
// that must be skipped.
func Downstream(spec model.PipelineSpec, failed string) map[string]bool {
	children := make(map[string][]string)
	for _, t := range spec.Tasks {
		for _, dep := range t.DependsOn {
			children[dep] = append(children[dep], t.ID)
		}
	}
	out := make(map[string]bool)
	stack := append([]string(nil), children[failed]...)
	for len(stack) > 0 {
		id := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if out[id] {
			continue
		}
		out[id] = true
		stack = append(stack, children[id]...)
	}
	return out
}

// DeriveID turns a pipeline name into a URL-safe id.
func DeriveID(name string) string {
	out := make([]byte, 0, len(name))
	lastDash := true
	for i := 0; i < len(name); i++ {
		c := name[i]
		switch {
		case c >= 'a' && c <= 'z', c >= '0' && c <= '9':
			out = append(out, c)
			lastDash = false
		case c >= 'A' && c <= 'Z':
			out = append(out, c+('a'-'A'))
			lastDash = false
		default:
			if !lastDash {
				out = append(out, '-')
				lastDash = true
			}
		}
	}
	for len(out) > 0 && out[len(out)-1] == '-' {
		out = out[:len(out)-1]
	}
	return string(out)
}
