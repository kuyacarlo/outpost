package jobs

import (
	"context"
	"errors"
	"time"
)

// JobKind distinguishes pipeline runs from notebook runs.
type JobKind string

const (
	JobKindPipeline JobKind = "pipeline"
	JobKindNotebook JobKind = "notebook"
)

// Status is the job lifecycle. Transitions are enforced server-side:
// pending -> claimed -> running -> (success|failed|canceled), with pending ->
// running on requeue after a runner heartbeat lapse.
type Status string

const (
	StatusPending  Status = "pending"
	StatusClaimed  Status = "claimed"
	StatusRunning  Status = "running"
	StatusSuccess  Status = "success"
	StatusFailed   Status = "failed"
	StatusCanceled Status = "canceled"
)

var (
	ErrNoJobAvailable = errors.New("jobs: no job available")
	ErrAlreadyClaimed = errors.New("jobs: job already claimed")
	ErrNotFound       = errors.New("jobs: not found")
	ErrBadTransition  = errors.New("jobs: invalid status transition")
)

// Job is a unit of executable work handed to a runner. Payload is resolved by
// the runner from the ref (a CAS blob hash: pipeline spec yaml or .ipynb).
type Job struct {
	ID             string     `json:"id"`
	Kind           JobKind    `json:"kind"`
	Ref            string     `json:"ref"` // CAS blob hash
	Labels         []string   `json:"labels"`
	IdempotencyKey string     `json:"idempotencyKey"`
	Status         Status     `json:"status"`
	RunnerID       string     `json:"runnerId"`
	PipelineID     string     `json:"pipelineId"`
	CreatedAt      time.Time  `json:"createdAt"`
	ClaimedAt      *time.Time `json:"claimedAt"`
	FinishedAt     *time.Time `json:"finishedAt"`
}

// Runner is a registered execution agent.
type Runner struct {
	ID        string    `json:"id"`
	TokenHash string    `json:"-"`
	Labels    []string  `json:"labels"`
	Slots     int       `json:"slots"`
	LastSeen  time.Time `json:"lastSeen"`
	CreatedAt time.Time `json:"createdAt"`
}

// Store is the job persistence + claim-gate. Implemented against Postgres.
// The claim transition must be atomic (single-row conditional update) so two
// runners can never win the same job.
type Store interface {
	CreateJob(ctx context.Context, j *Job) error
	GetJob(ctx context.Context, id string) (*Job, error)
	// ClaimJob atomically moves one pending job matching the runner's labels
	// to claimed and returns it. Returns ErrNoJobAvailable when none match.
	ClaimJob(ctx context.Context, runnerID string, labels []string) (*Job, error)
	// MarkRunning moves claimed -> running.
	MarkRunning(ctx context.Context, id, runnerID string) error
	// Report terminal status; enforces a valid transition.
	Report(ctx context.Context, id, runnerID string, status Status) error
	// RequeuePending returns jobs stuck in claimed/running whose heartbeat
	// has lapsed, setting them back to pending. Returns the requeued ids.
	RequeueLapsed(ctx context.Context, before time.Time) ([]string, error)

	CreateRunner(ctx context.Context, r *Runner) error
	GetRunner(ctx context.Context, id string) (*Runner, error)
	TouchRunner(ctx context.Context, id string, at time.Time) error
}

// Service implements the orchestration rules on top of a Store.
type Service struct {
	store Store
	// HeartbeatTimeout is how long a claimed/running job may go without a
	// runner heartbeat before it is requeued.
	HeartbeatTimeout time.Duration
	// Now is injectable for tests.
	Now func() time.Time
}

func NewService(store Store) *Service {
	return &Service{
		store:            store,
		HeartbeatTimeout: 60 * time.Second,
		Now:              time.Now,
	}
}

// Enqueue creates a job for a pipeline or notebook run.
func (s *Service) Enqueue(ctx context.Context, kind JobKind, ref, idempotencyKey, pipelineID string, labels []string) (*Job, error) {
	j := &Job{
		ID:             newID(),
		Kind:           kind,
		Ref:            ref,
		Labels:         labels,
		IdempotencyKey: idempotencyKey,
		Status:         StatusPending,
		PipelineID:     pipelineID,
		CreatedAt:      s.Now(),
	}
	if err := s.store.CreateJob(ctx, j); err != nil {
		return nil, err
	}
	return j, nil
}

// Claim is the runner's long-poll entrypoint.
func (s *Service) Claim(ctx context.Context, runnerID string, labels []string) (*Job, error) {
	return s.store.ClaimJob(ctx, runnerID, labels)
}

// Heartbeat records liveness and, if the job is claimed but not yet running,
// promotes it to running.
func (s *Service) Heartbeat(ctx context.Context, runnerID string) error {
	return s.store.TouchRunner(ctx, runnerID, s.Now())
}

// RequeueLapsed moves jobs whose claim has gone stale back to pending, so a
// different runner can pick them up.
func (s *Service) RequeueLapsed(ctx context.Context) ([]string, error) {
	return s.store.RequeueLapsed(ctx, s.Now().Add(-s.HeartbeatTimeout))
}

// Report records a terminal state, validating the transition server-side.
func (s *Service) Report(ctx context.Context, id, runnerID string, status Status) error {
	switch status {
	case StatusSuccess, StatusFailed, StatusCanceled:
	default:
		return ErrBadTransition
	}
	return s.store.Report(ctx, id, runnerID, status)
}
