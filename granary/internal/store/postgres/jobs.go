package postgres

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/kuyacarlo/granary/internal/jobs"
)

// JobStore persists jobs and runners in Postgres. The claim path uses a
// single-row conditional UPDATE (DECISION: no app-level mutex).
type JobStore struct {
	db *sql.DB
}

func NewJobStore(db *sql.DB) *JobStore { return &JobStore{db: db} }

const jobColumns = "id, kind, ref, labels, idempotency_key, status, runner_id, pipeline_id, created_at, claimed_at, finished_at"

func scanJob(row interface{ Scan(...any) error }) (*jobs.Job, error) {
	j := &jobs.Job{}
	var labels []string
	err := row.Scan(&j.ID, &j.Kind, &j.Ref, &labels, &j.IdempotencyKey, &j.Status,
		&j.RunnerID, &j.PipelineID, &j.CreatedAt, &j.ClaimedAt, &j.FinishedAt)
	if err != nil {
		return nil, err
	}
	j.Labels = labels
	return j, nil
}

func (s *JobStore) CreateJob(ctx context.Context, j *jobs.Job) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO jobs (id, kind, ref, labels, idempotency_key, status, runner_id, pipeline_id, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		j.ID, j.Kind, j.Ref, j.Labels, j.IdempotencyKey, j.Status, j.RunnerID, j.PipelineID, j.CreatedAt)
	return err
}

func (s *JobStore) GetJob(ctx context.Context, id string) (*jobs.Job, error) {
	row := s.db.QueryRowContext(ctx, "SELECT "+jobColumns+" FROM jobs WHERE id = $1", id)
	j, err := scanJob(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, jobs.ErrNotFound
	}
	return j, err
}

// ClaimJob atomically flips one pending job (matching labels) to claimed.
// The WHERE on status makes concurrent claims race-safe: exactly one UPDATE
// wins the row lock and returns it; the rest affect zero rows.
func (s *JobStore) ClaimJob(ctx context.Context, runnerID string, labels []string) (*jobs.Job, error) {
	var id string
	err := s.db.QueryRowContext(ctx, `
		UPDATE jobs
		SET status = 'claimed', runner_id = $1, claimed_at = now()
		WHERE id = (
			SELECT id FROM jobs
			WHERE status = 'pending'
			  AND labels <@ $2::text[]          -- runner has all required labels
			ORDER BY created_at
			LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		RETURNING id`,
		runnerID, labels).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, jobs.ErrNoJobAvailable
	}
	if err != nil {
		return nil, err
	}
	return s.GetJob(ctx, id)
}

func (s *JobStore) MarkRunning(ctx context.Context, id, runnerID string) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE jobs SET status = 'running', runner_id = $2
		WHERE id = $1 AND status = 'claimed'`,
		id, runnerID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return jobs.ErrBadTransition
	}
	return nil
}

func (s *JobStore) Report(ctx context.Context, id, runnerID string, status jobs.Status) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE jobs SET status = $2, runner_id = $3, finished_at = now()
		WHERE id = $1 AND status = 'running'`,
		id, status, runnerID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return jobs.ErrBadTransition
	}
	return nil
}

func (s *JobStore) RequeueLapsed(ctx context.Context, before time.Time) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `
		UPDATE jobs
		SET status = 'pending', runner_id = NULL
		WHERE (status = 'claimed' OR status = 'running')
		  AND claimed_at < $1
		RETURNING id`,
		before)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (s *JobStore) CreateRunner(ctx context.Context, r *jobs.Runner) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO runners (id, token_hash, labels, slots)
		VALUES ($1, $2, $3, $4)`,
		r.ID, r.TokenHash, r.Labels, r.Slots)
	return err
}

func (s *JobStore) GetRunner(ctx context.Context, id string) (*jobs.Runner, error) {
	r := &jobs.Runner{}
	err := s.db.QueryRowContext(ctx, `
		SELECT id, token_hash, labels, slots, last_seen, created_at
		FROM runners WHERE id = $1`, id).
		Scan(&r.ID, &r.TokenHash, &r.Labels, &r.Slots, &r.LastSeen, &r.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, jobs.ErrNotFound
	}
	return r, err
}

func (s *JobStore) TouchRunner(ctx context.Context, id string, at time.Time) error {
	_, err := s.db.ExecContext(ctx, `UPDATE runners SET last_seen = $2 WHERE id = $1`, id, at)
	return err
}
