package api

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/kuyacarlo/granary/internal/jobs"
)

var errJobNotFound = errors.New("job not found")

// memJobStore is a minimal jobs.Store for API tests.
type memJobStore struct {
	mu   sync.Mutex
	jobs map[string]*jobs.Job
}

func newMemJobStore() *memJobStore { return &memJobStore{jobs: map[string]*jobs.Job{}} }

func (m *memJobStore) CreateJob(_ context.Context, j *jobs.Job) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.jobs[j.ID] = j
	return nil
}

func (m *memJobStore) GetJob(_ context.Context, id string) (*jobs.Job, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return nil, jobs.ErrNotFound
	}
	return j, nil
}

func (m *memJobStore) ClaimJob(_ context.Context, runnerID string, labels []string) (*jobs.Job, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		if j.Status != jobs.StatusPending {
			continue
		}
		j.Status = jobs.StatusClaimed
		j.RunnerID = runnerID
		now := time.Now()
		j.ClaimedAt = &now
		return j, nil
	}
	return nil, jobs.ErrNoJobAvailable
}

func (m *memJobStore) MarkRunning(_ context.Context, id, runnerID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return jobs.ErrNotFound
	}
	j.Status = jobs.StatusRunning
	return nil
}

func (m *memJobStore) Report(_ context.Context, id, runnerID string, status jobs.Status) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return jobs.ErrNotFound
	}
	j.Status = status
	now := time.Now()
	j.FinishedAt = &now
	return nil
}

func (m *memJobStore) RequeueLapsed(_ context.Context, before time.Time) ([]string, error) {
	return nil, nil
}

func (m *memJobStore) CreateRunner(_ context.Context, r *jobs.Runner) error { return nil }
func (m *memJobStore) GetRunner(_ context.Context, id string) (*jobs.Runner, error) {
	return nil, errJobNotFound
}
func (m *memJobStore) TouchRunner(_ context.Context, id string, at time.Time) error { return nil }
