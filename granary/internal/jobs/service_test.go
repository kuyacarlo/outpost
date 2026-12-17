package jobs

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sync"
	"testing"
	"time"
)

func randHash() string {
	b := make([]byte, 32)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// memoryStore implements Store with the same atomicity contract the Postgres
// store must honor: ClaimJob is safe under concurrent calls.
type memoryStore struct {
	mu      sync.Mutex
	jobs    map[string]*Job
	runners map[string]*Runner
	now     func() time.Time
}

func newMemoryStore() *memoryStore {
	return &memoryStore{jobs: map[string]*Job{}, runners: map[string]*Runner{}, now: time.Now}
}

func (m *memoryStore) CreateJob(_ context.Context, j *Job) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.jobs[j.ID] = j
	return nil
}

func (m *memoryStore) GetJob(_ context.Context, id string) (*Job, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return nil, ErrNotFound
	}
	return j, nil
}

// ClaimJob serializes on the mutex, then only one claimant can win the
// status flip — mirrors the single-row conditional UPDATE in Postgres.
func (m *memoryStore) ClaimJob(_ context.Context, runnerID string, labels []string) (*Job, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		if j.Status != StatusPending {
			continue
		}
		if !labelsMatch(j.Labels, labels) {
			continue
		}
		j.Status = StatusClaimed
		j.RunnerID = runnerID
		now := m.now()
		j.ClaimedAt = &now
		return j, nil
	}
	return nil, ErrNoJobAvailable
}

func (m *memoryStore) MarkRunning(_ context.Context, id, runnerID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return ErrNotFound
	}
	if j.Status != StatusClaimed {
		return ErrBadTransition
	}
	j.Status = StatusRunning
	j.RunnerID = runnerID
	return nil
}

func (m *memoryStore) Report(_ context.Context, id, runnerID string, status Status) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return ErrNotFound
	}
	// A job must be running before a terminal report is accepted. This is the
	// documented strict ordering: claimed -> running -> terminal.
	if j.Status != StatusRunning {
		return ErrBadTransition
	}
	j.Status = status
	j.RunnerID = runnerID
	now := m.now()
	j.FinishedAt = &now
	return nil
}

func (m *memoryStore) RequeueLapsed(_ context.Context, before time.Time) ([]string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []string
	for _, j := range m.jobs {
		if j.Status == StatusClaimed || j.Status == StatusRunning {
			if j.ClaimedAt != nil && j.ClaimedAt.Before(before) {
				j.Status = StatusPending
				j.RunnerID = ""
				out = append(out, j.ID)
			}
		}
	}
	return out, nil
}

func (m *memoryStore) CreateRunner(_ context.Context, r *Runner) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.runners[r.ID] = r
	return nil
}

func (m *memoryStore) GetRunner(_ context.Context, id string) (*Runner, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	r, ok := m.runners[id]
	if !ok {
		return nil, ErrNotFound
	}
	return r, nil
}

func (m *memoryStore) TouchRunner(_ context.Context, id string, at time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	r, ok := m.runners[id]
	if !ok {
		return ErrNotFound
	}
	r.LastSeen = at
	return nil
}

func labelsMatch(required, have []string) bool {
	for _, req := range required {
		found := false
		for _, h := range have {
			if h == req {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

func TestEnqueueThenClaim(t *testing.T) {
	ctx := context.Background()
	svc := NewService(newMemoryStore())
	j, err := svc.Enqueue(ctx, JobKindPipeline, randHash(), "key-1", "pipe-1", []string{"cpu"})
	if err != nil {
		t.Fatalf("Enqueue: %v", err)
	}
	if j.Status != StatusPending {
		t.Fatalf("status = %s, want pending", j.Status)
	}
	got, err := svc.Claim(ctx, "runner-1", []string{"cpu"})
	if err != nil {
		t.Fatalf("Claim: %v", err)
	}
	if got.ID != j.ID || got.Status != StatusClaimed {
		t.Fatalf("got %+v, want job %s claimed", got, j.ID)
	}
}

func TestClaimRespectsLabels(t *testing.T) {
	ctx := context.Background()
	svc := NewService(newMemoryStore())
	svc.Enqueue(ctx, JobKindNotebook, randHash(), "k2", "pipe-2", []string{"gpu"})

	if _, err := svc.Claim(ctx, "runner-1", []string{"cpu"}); err != ErrNoJobAvailable {
		t.Fatalf("wrong-label claim = %v, want ErrNoJobAvailable", err)
	}
	got, err := svc.Claim(ctx, "runner-1", []string{"gpu"})
	if err != nil || got == nil {
		t.Fatalf("matching claim = %v,%v want a job", got, err)
	}
}

func TestConcurrentClaimsOnlyOneWins(t *testing.T) {
	ctx := context.Background()
	svc := NewService(newMemoryStore())
	svc.Enqueue(ctx, JobKindPipeline, randHash(), "k3", "pipe-3", nil)

	const n = 8
	results := make(chan error, n)
	for i := 0; i < n; i++ {
		go func() {
			_, err := svc.Claim(ctx, "r", nil)
			results <- err
		}()
	}
	wins := 0
	noJob := 0
	for i := 0; i < n; i++ {
		err := <-results
		if err == nil {
			wins++
		} else if errors.Is(err, ErrNoJobAvailable) {
			noJob++
		}
	}
	if wins != 1 || noJob != n-1 {
		t.Fatalf("wins=%d noJob=%d, want 1/%d", wins, noJob, n-1)
	}
}

func TestReportValidatesTransition(t *testing.T) {
	ctx := context.Background()
	store := newMemoryStore()
	svc := NewService(store)
	j, _ := svc.Enqueue(ctx, JobKindPipeline, randHash(), "k4", "pipe-4", nil)
	svc.Claim(ctx, "r", nil)

	if err := svc.Report(ctx, j.ID, "r", StatusFailed); err == nil {
		t.Fatal("report failed from claimed should error (must run first)")
	}
	// Proper flow: mark running, then report.
	store.MarkRunning(ctx, j.ID, "r")
	if err := svc.Report(ctx, j.ID, "r", StatusSuccess); err != nil {
		t.Fatalf("report success: %v", err)
	}
	// Terminal is terminal: no further transitions.
	if err := svc.Report(ctx, j.ID, "r", StatusSuccess); err != ErrBadTransition {
		t.Fatalf("second terminal report = %v, want ErrBadTransition", err)
	}
}

func TestRequeueLapsed(t *testing.T) {
	ctx := context.Background()
	store := newMemoryStore()
	svc := NewService(store)
	// Pin now, then let the clock move.
	base := time.Date(2026, 8, 14, 10, 0, 0, 0, time.UTC)
	svc.Now = func() time.Time { return base }
	store.now = svc.Now
	j, _ := svc.Enqueue(ctx, JobKindPipeline, randHash(), "k5", "pipe-5", nil)
	svc.Claim(ctx, "r", nil) // claimedAt = now (base)

	// A lapse later, requeue should pick it up.
	svc.Now = func() time.Time { return base.Add(2 * time.Minute) }
	ids, err := svc.RequeueLapsed(ctx)
	if err != nil {
		t.Fatalf("RequeueLapsed: %v", err)
	}
	if len(ids) != 1 || ids[0] != j.ID {
		t.Fatalf("requeued = %v, want [%s]", ids, j.ID)
	}
	got, _ := svc.store.GetJob(ctx, j.ID)
	if got.Status != StatusPending || got.RunnerID != "" {
		t.Fatalf("after requeue: status=%s runner=%q, want pending/empty", got.Status, got.RunnerID)
	}
}

func TestNoRequeueWithinTimeout(t *testing.T) {
	ctx := context.Background()
	store := newMemoryStore()
	svc := NewService(store)
	base := time.Date(2026, 8, 14, 10, 0, 0, 0, time.UTC)
	svc.Now = func() time.Time { return base }
	store.now = svc.Now
	svc.Enqueue(ctx, JobKindPipeline, randHash(), "k6", "pipe-6", nil)
	svc.Claim(ctx, "r", nil)

	svc.Now = func() time.Time { return base.Add(30 * time.Second) }
	ids, err := svc.RequeueLapsed(ctx)
	if err != nil {
		t.Fatalf("RequeueLapsed: %v", err)
	}
	if len(ids) != 0 {
		t.Fatalf("requeued within timeout: %v", ids)
	}
}
