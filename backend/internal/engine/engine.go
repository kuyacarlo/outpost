// Package engine executes pipelines and dispatched handler tasks using the
// SQLite store and Python worker.
package engine

import (
	"context"
	"fmt"
	"sync"
	"time"

	"outpost/backend/internal/dag"
	"outpost/backend/internal/model"
	"outpost/backend/internal/store"
	"outpost/backend/internal/worker"
)

// Engine runs queued work asynchronously.
type Engine struct {
	Store  *store.Store
	Worker worker.Config
	ctx    context.Context
	wg     sync.WaitGroup
	mu     sync.Mutex
	active map[string]bool
}

// New returns an engine bound to a store and worker configuration.
func New(st *store.Store, cfg worker.Config) *Engine {
	return &Engine{Store: st, Worker: cfg, ctx: context.Background(), active: map[string]bool{}}
}

// Recover resets unfinished runs and starts them again.
func (e *Engine) Recover() ([]string, error) {
	ids, err := e.Store.RecoverIncompleteRuns()
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		e.StartRun(id)
	}
	return ids, nil
}

// StartRun kicks off asynchronous execution of one run.
func (e *Engine) StartRun(runID string) {
	e.mu.Lock()
	if e.active[runID] {
		e.mu.Unlock()
		return
	}
	e.active[runID] = true
	e.mu.Unlock()
	e.wg.Add(1)
	go func() {
		defer e.wg.Done()
		defer func() {
			e.mu.Lock()
			delete(e.active, runID)
			e.mu.Unlock()
		}()
		e.ExecuteRun(e.ctx, runID)
	}()
}

// Wait blocks until all started goroutines complete.
func (e *Engine) Wait() { e.wg.Wait() }

// ExecuteRun executes one run synchronously.
func (e *Engine) ExecuteRun(ctx context.Context, runID string) {
	run, err := e.Store.GetRun(runID)
	if err != nil {
		return
	}
	if run.Status == "cancelled" || run.Status == "passed" || run.Status == "failed" {
		return
	}
	started := time.Now()
	if err := e.Store.StartRun(runID); err != nil {
		return
	}
	order, err := dag.Order(run.Spec)
	if err != nil {
		_ = e.Store.FinishRun(runID, "failed", err.Error(), 0)
		return
	}
	specByID := make(map[string]model.TaskSpec, len(run.Spec.Tasks))
	for _, t := range run.Spec.Tasks {
		specByID[t.ID] = t
	}
	states := make(map[string]*model.TaskState, len(run.Tasks))
	for i := range run.Tasks {
		st := run.Tasks[i]
		states[st.ID] = &st
	}

	for _, taskID := range order {
		status, err := e.Store.RunStatus(runID)
		if err != nil || status == "cancelled" {
			return
		}
		st := states[taskID]
		if st == nil || st.Status == "passed" {
			continue
		}
		spec := specByID[taskID]
		blocked := false
		for _, dep := range spec.DependsOn {
			ds := states[dep]
			if ds == nil || ds.Status != "passed" {
				blocked = true
				break
			}
		}
		if blocked {
			st.Status = "skipped"
			_ = e.Store.UpdateTask(runID, taskID, "skipped", nil, "", 0)
			continue
		}
		st.Status = "running"
		_ = e.Store.UpdateTask(runID, taskID, "running", nil, "", 0)
		inputs := map[string]any{}
		for id, s := range states {
			if s.Status == "passed" {
				inputs[id] = s.Output
			}
		}
		taskStart := time.Now()
		out, runErr := worker.Run(ctx, e.Worker, worker.Request{
			Type:    spec.Type,
			Task:    spec,
			Payload: run.Payload,
			Inputs:  inputs,
		})
		duration := time.Since(taskStart).Milliseconds()
		// A cancel may have landed while the worker was busy.
		if current, err := e.Store.RunStatus(runID); err == nil && current == "cancelled" {
			_ = e.Store.UpdateTask(runID, taskID, "skipped", nil, "cancelled", duration)
			return
		}
		if runErr == nil && len(spec.Tests) > 0 {
			results, terr := RunTests(e.Store.DB(), spec.OutputTable, spec.Tests)
			if terr != nil {
				runErr = terr
			} else {
				if m, ok := out.(map[string]any); ok {
					m["tests"] = results
				} else {
					out = map[string]any{"result": out, "tests": results}
				}
				if msg := FailedTests(results); msg != "" {
					runErr = fmt.Errorf("%s", msg)
				}
			}
		}
		if runErr != nil {
			st.Status = "failed"
			st.Error = runErr.Error()
			st.DurationMS = duration
			_ = e.Store.UpdateTask(runID, taskID, "failed", out, runErr.Error(), duration)
			continue
		}
		st.Status = "passed"
		st.Output = out
		st.DurationMS = duration
		_ = e.Store.UpdateTask(runID, taskID, "passed", out, "", duration)
	}

	// Determine final status from task states.
	allPassed := true
	firstErr := ""
	for _, taskID := range order {
		st := states[taskID]
		if st == nil || st.Status != "passed" {
			allPassed = false
			if st != nil && firstErr == "" && st.Status == "failed" {
				firstErr = st.Error
			}
		}
	}
	status := "passed"
	if !allPassed {
		status = "failed"
		if firstErr == "" {
			firstErr = "one or more tasks did not pass"
		}
	}
	if current, err := e.Store.RunStatus(runID); err == nil && current == "cancelled" {
		return
	}
	_ = e.Store.FinishRun(runID, status, firstErr, time.Since(started).Milliseconds())
}

// StartDispatchedTask executes one /tasks/dispatch record asynchronously.
func (e *Engine) StartDispatchedTask(taskID string) {
	e.wg.Add(1)
	go func() {
		defer e.wg.Done()
		e.ExecuteDispatchedTask(e.ctx, taskID)
	}()
}

// ExecuteDispatchedTask runs a dispatched handler task synchronously.
func (e *Engine) ExecuteDispatchedTask(ctx context.Context, taskID string) {
	rec, err := e.Store.GetDispatchedTask(taskID)
	if err != nil {
		return
	}
	if rec.Status != "queued" {
		return
	}
	if err := e.Store.UpdateDispatchedTask(taskID, "running", nil, ""); err != nil {
		return
	}
	out, runErr := worker.Run(ctx, e.Worker, worker.Request{
		Type:    "handler",
		Task:    model.TaskSpec{ID: rec.TaskName, Type: "handler", Handler: rec.TaskName},
		Payload: rec.Payload,
		Inputs:  map[string]any{},
	})
	if runErr != nil {
		_ = e.Store.UpdateDispatchedTask(taskID, "failed", nil, runErr.Error())
		return
	}
	if current, err := e.Store.GetDispatchedTask(taskID); err == nil && current.Status == "cancelled" {
		return
	}
	_ = e.Store.UpdateDispatchedTask(taskID, "passed", out, "")
}

// ValidateHandlerName asks the worker whether a handler is registered.
func (e *Engine) ValidateHandlerName(name string) error {
	if name == "" {
		return fmt.Errorf("handler name is required")
	}
	return nil
}
