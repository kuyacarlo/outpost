package gateway

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
)

type TaskDispatchPayload struct {
	PipelineID string         `json:"pipeline_id"`
	TaskName   string         `json:"task_name"`
	Payload    map[string]any `json:"payload"`
	CreatedAt  time.Time      `json:"created_at"`
}

type TaskQueue interface {
	Push(task TaskDispatchPayload) error
	Pop() (*TaskDispatchPayload, error)
	Len() int
}

type MemoryTaskQueue struct {
	mu    sync.Mutex
	tasks []TaskDispatchPayload
}

func NewMemoryTaskQueue() *MemoryTaskQueue {
	return &MemoryTaskQueue{
		tasks: make([]TaskDispatchPayload, 0),
	}
}

func (q *MemoryTaskQueue) Push(task TaskDispatchPayload) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	task.CreatedAt = time.Now()
	q.tasks = append(q.tasks, task)
	return nil
}

func (q *MemoryTaskQueue) Pop() (*TaskDispatchPayload, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if len(q.tasks) == 0 {
		return nil, nil
	}
	t := q.tasks[0]
	q.tasks = q.tasks[1:]
	return &t, nil
}

func (q *MemoryTaskQueue) Len() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	return len(q.tasks)
}

type TaskStatus string

const (
	StatusQueued     TaskStatus = "queued"
	StatusRunning    TaskStatus = "running"
	StatusCompleted  TaskStatus = "completed"
	StatusFailed     TaskStatus = "failed"
	StatusTerminated TaskStatus = "terminated"
)

// terminal reports whether the status is a final state (no further transitions).
func (s TaskStatus) terminal() bool {
	return s == StatusCompleted || s == StatusFailed || s == StatusTerminated
}

var ErrIllegalTransition = errors.New("illegal task status transition")

// allowedTransitions defines the legal lifecycle. Queued may run or be
// terminated; running may complete, fail, or be terminated; terminal states
// never transition.
var allowedTransitions = map[TaskStatus][]TaskStatus{
	StatusQueued:     {StatusRunning, StatusTerminated},
	StatusRunning:    {StatusCompleted, StatusFailed, StatusTerminated},
	StatusCompleted:  {},
	StatusFailed:     {},
	StatusTerminated: {},
}

// canTransition reports whether moving from -> to is legal.
func canTransition(from, to TaskStatus) bool {
	for _, s := range allowedTransitions[from] {
		if s == to {
			return true
		}
	}
	return false
}

type TaskRecord struct {
	ID         string         `json:"id"`
	PipelineID string         `json:"pipeline_id"`
	TaskName   string         `json:"task_name"`
	Payload    map[string]any `json:"payload,omitempty"`
	Status     TaskStatus     `json:"status"`
	Output     any            `json:"output,omitempty"`
	Error      string         `json:"error,omitempty"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
}

// TaskExecutor runs a dispatched task and returns its output.
type TaskExecutor interface {
	Execute(ctx context.Context, rec *TaskRecord) (any, error)
}

// ExecutorFunc adapts a plain function to TaskExecutor.
type ExecutorFunc func(ctx context.Context, rec *TaskRecord) (any, error)

func (f ExecutorFunc) Execute(ctx context.Context, rec *TaskRecord) (any, error) {
	return f(ctx, rec)
}

// retryBackoff returns the delay before retry attempt n (1-based).
func retryBackoff(n int) time.Duration {
	base := 100 * time.Millisecond
	max := 2 * time.Second
	d := base << (n - 1)
	if d > max {
		return max
	}
	return d
}

// RetryExecutor wraps an executor with bounded retries on transient failure.
// Non-retryable errors (marked via RetryableError) are not retried.
type RetryExecutor struct {
	Inner     TaskExecutor
	Attempts  int
	BaseDelay time.Duration
}

func (r *RetryExecutor) Execute(ctx context.Context, rec *TaskRecord) (any, error) {
	attempts := r.Attempts
	if attempts <= 0 {
		attempts = 1
	}
	var lastErr error
	for i := 1; i <= attempts; i++ {
		out, err := r.Inner.Execute(ctx, rec)
		if err == nil {
			return out, nil
		}
		lastErr = err
		var rn *RetryableError
		if errors.As(err, &rn) && !rn.Retryable {
			return nil, err
		}
		if i == attempts {
			break
		}
		delay := retryBackoff(i)
		if r.BaseDelay > 0 {
			delay = r.BaseDelay << (i - 1)
			if delay > maxBackoff {
				delay = maxBackoff
			}
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(delay):
		}
	}
	return nil, lastErr
}

const maxBackoff = 2 * time.Second

// RetryableError marks executor errors with a retry hint.
type RetryableError struct {
	Err       error
	Retryable bool
}

func (e *RetryableError) Error() string { return e.Err.Error() }
func (e *RetryableError) Unwrap() error { return e.Err }

// NonRetryable wraps err so RetryExecutor will not retry it.
func NonRetryable(err error) error {
	return &RetryableError{Err: err, Retryable: false}
}

// TimeoutExecutor enforces a per-task execution deadline.
type TimeoutExecutor struct {
	Inner   TaskExecutor
	Timeout time.Duration
}

func (t *TimeoutExecutor) Execute(ctx context.Context, rec *TaskRecord) (any, error) {
	if t.Timeout <= 0 {
		return t.Inner.Execute(ctx, rec)
	}
	ctx, cancel := context.WithTimeout(ctx, t.Timeout)
	defer cancel()
	return t.Inner.Execute(ctx, rec)
}

// taskKey returns a stable dedup key for a dispatch payload.
func taskKey(p TaskDispatchPayload) string {
	b, _ := json.Marshal(struct {
		P string         `json:"p"`
		T string         `json:"t"`
		D map[string]any `json:"d"`
	}{p.PipelineID, p.TaskName, p.Payload})
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:16])
}

// TaskRegistry tracks dispatched tasks through their lifecycle.
type TaskRegistry struct {
	mu        sync.Mutex
	tasks     map[string]*TaskRecord
	byKey     map[string]string // dedup key -> task id
	exec      TaskExecutor
	seq       uint64
	maxActive int // 0 = unlimited
	active    int
}

func NewTaskRegistry(exec TaskExecutor) *TaskRegistry {
	return &TaskRegistry{
		tasks: make(map[string]*TaskRecord),
		byKey: make(map[string]string),
		exec:  exec,
	}
}

// SetMaxActive limits concurrent task executions; extra tasks wait queued.
func (r *TaskRegistry) SetMaxActive(n int) {
	r.mu.Lock()
	r.maxActive = n
	r.mu.Unlock()
}

// Submit registers a new task and runs it asynchronously when an executor is
// configured. Returns the task record (status queued or running), or an
// existing record for a duplicate submission (deduped=true).
func (r *TaskRegistry) Submit(pipelineID, taskName string, payload map[string]any) *TaskRecord {
	key := taskKey(TaskDispatchPayload{PipelineID: pipelineID, TaskName: taskName, Payload: payload})

	r.mu.Lock()
	if id, ok := r.byKey[key]; ok {
		if rec, ok2 := r.tasks[id]; ok2 && !rec.Status.terminal() {
			r.mu.Unlock()
			return rec
		}
		delete(r.byKey, key)
	}

	r.seq++
	rec := &TaskRecord{
		ID:         fmt.Sprintf("task-%d", r.seq),
		PipelineID: pipelineID,
		TaskName:   taskName,
		Payload:    payload,
		Status:     StatusQueued,
		CreatedAt:  time.Now(),
		UpdatedAt:  time.Now(),
	}
	r.tasks[rec.ID] = rec
	r.byKey[key] = rec.ID
	r.mu.Unlock()

	if r.exec != nil {
		go r.run(rec)
	}
	return rec
}

// transitionLocked validates and applies a status change. Caller must hold r.mu.
func (r *TaskRegistry) transitionLocked(rec *TaskRecord, to TaskStatus, output any, errMsg string) error {
	if !canTransition(rec.Status, to) {
		return ErrIllegalTransition
	}
	rec.Status = to
	rec.Output = output
	rec.Error = errMsg
	rec.UpdatedAt = time.Now()
	return nil
}

func (r *TaskRegistry) run(rec *TaskRecord) {
	// Concurrency gate: wait for a slot if maxActive is set.
	r.mu.Lock()
	maxActive := r.maxActive
	r.mu.Unlock()
	if maxActive > 0 {
		for {
			r.mu.Lock()
			if r.active < r.maxActive && rec.Status == StatusQueued {
				if err := r.transitionLocked(rec, StatusRunning, nil, ""); err == nil {
					r.active++
					r.mu.Unlock()
					break
				}
			}
			terminated := rec.Status == StatusTerminated
			r.mu.Unlock()
			if terminated {
				return
			}
			time.Sleep(10 * time.Millisecond)
		}
	} else {
		r.mu.Lock()
		_ = r.transitionLocked(rec, StatusRunning, nil, "")
		r.mu.Unlock()
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Watch for termination requests while running.
	done := make(chan struct{})
	go func() {
		t := time.NewTicker(25 * time.Millisecond)
		defer t.Stop()
		for {
			select {
			case <-done:
				return
			case <-t.C:
				r.mu.Lock()
				terminated := rec.Status == StatusTerminated
				r.mu.Unlock()
				if terminated {
					cancel()
					return
				}
			}
		}
	}()

	out, err := r.exec.Execute(ctx, rec)
	close(done)

	r.mu.Lock()
	defer r.mu.Unlock()
	if maxActive > 0 {
		r.active--
	}
	if rec.Status == StatusTerminated {
		return // already terminated; keep terminal state
	}
	if err != nil {
		_ = r.transitionLocked(rec, StatusFailed, nil, err.Error())
	} else {
		_ = r.transitionLocked(rec, StatusCompleted, out, "")
	}
}

// Terminate marks a queued or running task as terminated. Returns false if the
// task is missing or already terminal.
func (r *TaskRegistry) Terminate(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	rec, ok := r.tasks[id]
	if !ok {
		return false
	}
	if rec.Status.terminal() {
		return false
	}
	rec.Status = StatusTerminated
	rec.Error = "terminated"
	rec.UpdatedAt = time.Now()
	return true
}

func (r *TaskRegistry) Get(id string) (*TaskRecord, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	rec, ok := r.tasks[id]
	if !ok {
		return nil, false
	}
	// Return a copy: callers must not race with async status transitions.
	cp := *rec
	return &cp, true
}

// AuthHook authenticates/authorizes dispatch requests. Return nil to allow;
// a non-nil error rejects the request (its message becomes the HTTP error).
type AuthHook func(r *http.Request, payload TaskDispatchPayload) error

type GatewayHandler struct {
	queue    TaskQueue
	registry *TaskRegistry
	auth     AuthHook
	maxBody  int64
}

func NewGatewayHandler(q TaskQueue, registry *TaskRegistry) *GatewayHandler {
	return &GatewayHandler{queue: q, registry: registry, maxBody: 1 << 20}
}

// SetAuth installs an authentication hook applied to dispatch requests.
func (h *GatewayHandler) SetAuth(fn AuthHook) { h.auth = fn }

// SetMaxBodyBytes caps the dispatch request body size (0 = default 1 MiB).
func (h *GatewayHandler) SetMaxBodyBytes(n int64) {
	if n > 0 {
		h.maxBody = n
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func (h *GatewayHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet && r.URL.Path == "/healthz" {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status":"ok"}`))
		return
	}

	if r.Method == http.MethodPost && r.URL.Path == "/api/v1/tasks/dispatch" {
		r.Body = http.MaxBytesReader(w, r.Body, h.maxBody)
		var req TaskDispatchPayload
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			var mb *http.MaxBytesError
			if errors.As(err, &mb) {
				http.Error(w, "request body too large", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, fmt.Sprintf("invalid json payload: %v", err), http.StatusBadRequest)
			return
		}
		if req.PipelineID == "" || req.TaskName == "" {
			http.Error(w, "pipeline_id and task_name required", http.StatusBadRequest)
			return
		}
		if h.auth != nil {
			if err := h.auth(r, req); err != nil {
				http.Error(w, fmt.Sprintf("unauthorized: %v", err), http.StatusUnauthorized)
				return
			}
		}

		if err := h.queue.Push(req); err != nil {
			http.Error(w, fmt.Sprintf("failed to queue task: %v", err), http.StatusInternalServerError)
			return
		}

		var rec *TaskRecord
		if h.registry != nil {
			rec = h.registry.Submit(req.PipelineID, req.TaskName, req.Payload)
		}

		resp := map[string]any{
			"status":   "queued",
			"pipeline": req.PipelineID,
			"task":     req.TaskName,
		}
		if rec != nil {
			resp["task_id"] = rec.ID
		}

		writeJSON(w, http.StatusAccepted, resp)
		return
	}

	// DELETE /api/v1/tasks/{id} — terminate a queued/running task.
	if r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/v1/tasks/") {
		if h.registry == nil {
			http.Error(w, "task registry not configured", http.StatusNotImplemented)
			return
		}
		id := strings.TrimPrefix(r.URL.Path, "/api/v1/tasks/")
		if h.registry.Terminate(id) {
			writeJSON(w, http.StatusOK, map[string]string{"status": "terminated", "task_id": id})
			return
		}
		if _, ok := h.registry.Get(id); !ok {
			http.Error(w, "task not found", http.StatusNotFound)
			return
		}
		http.Error(w, "task already in terminal state", http.StatusConflict)
		return
	}

	// GET /api/v1/tasks/{id}
	if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/v1/tasks/") {
		id := strings.TrimPrefix(r.URL.Path, "/api/v1/tasks/")
		if h.registry == nil {
			http.Error(w, "task registry not configured", http.StatusNotImplemented)
			return
		}
		rec, ok := h.registry.Get(id)
		if !ok {
			http.Error(w, "task not found", http.StatusNotFound)
			return
		}
		writeJSON(w, http.StatusOK, rec)
		return
	}

	http.NotFound(w, r)
}
