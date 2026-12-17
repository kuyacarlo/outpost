package postgres

import (
	"context"
	"database/sql"
	"errors"

	"github.com/kuyacarlo/granary/internal/dataset"
	"github.com/kuyacarlo/granary/internal/domain"
)

// DatasetStore persists dataset metadata. File content lives in CAS; this
// store only records rows.
type DatasetStore struct {
	db *sql.DB
}

func NewDatasetStore(db *sql.DB) *DatasetStore { return &DatasetStore{db: db} }

func (s *DatasetStore) CreateDataset(ctx context.Context, d *domain.Dataset) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO datasets (id, org_id, name, slug, description, visibility, latest_seq)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		d.ID, d.OrgID, d.Name, d.Slug, d.Description, d.Visibility, d.LatestSeq)
	return err
}

func (s *DatasetStore) GetDataset(ctx context.Context, id string) (*domain.Dataset, error) {
	d := &domain.Dataset{}
	err := s.db.QueryRowContext(ctx, `
		SELECT id, org_id, name, slug, description, visibility, latest_seq, created_at
		FROM datasets WHERE id = $1`, id).
		Scan(&d.ID, &d.OrgID, &d.Name, &d.Slug, &d.Description, &d.Visibility, &d.LatestSeq, &d.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, dataset.ErrNotFound
	}
	return d, err
}

func (s *DatasetStore) ListDatasets(ctx context.Context, orgID string) ([]domain.Dataset, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, org_id, name, slug, description, visibility, latest_seq, created_at
		FROM datasets WHERE org_id = $1 ORDER BY created_at DESC`, orgID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Dataset
	for rows.Next() {
		d := domain.Dataset{}
		if err := rows.Scan(&d.ID, &d.OrgID, &d.Name, &d.Slug, &d.Description, &d.Visibility, &d.LatestSeq, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *DatasetStore) CreateVersion(ctx context.Context, v *domain.DatasetVersion) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO dataset_versions (id, dataset_id, seq, message, author_id, manifest_hash, parent_version_id, produced_by_run_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		v.ID, v.DatasetID, v.Seq, v.Message, nullable(v.AuthorID), v.ManifestHash, nullable(v.ParentVersionID), nullable(v.ProducedByRunID)); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE datasets SET latest_seq = $2 WHERE id = $1`, v.DatasetID, v.Seq); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *DatasetStore) GetVersion(ctx context.Context, id string) (*domain.DatasetVersion, error) {
	v := &domain.DatasetVersion{}
	var author, parent, run sql.NullString
	err := s.db.QueryRowContext(ctx, `
		SELECT id, dataset_id, seq, message, author_id, manifest_hash, parent_version_id, produced_by_run_id, created_at
		FROM dataset_versions WHERE id = $1`, id).
		Scan(&v.ID, &v.DatasetID, &v.Seq, &v.Message, &author, &v.ManifestHash, &parent, &run, &v.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, dataset.ErrNotFound
	}
	v.AuthorID = author.String
	v.ParentVersionID = parent.String
	v.ProducedByRunID = run.String
	return v, err
}

func (s *DatasetStore) GetVersionBySeq(ctx context.Context, datasetID string, seq int) (*domain.DatasetVersion, error) {
	v := &domain.DatasetVersion{}
	var author, parent, run sql.NullString
	err := s.db.QueryRowContext(ctx, `
		SELECT id, dataset_id, seq, message, author_id, manifest_hash, parent_version_id, produced_by_run_id, created_at
		FROM dataset_versions WHERE dataset_id = $1 AND seq = $2`, datasetID, seq).
		Scan(&v.ID, &v.DatasetID, &v.Seq, &v.Message, &author, &v.ManifestHash, &parent, &run, &v.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, dataset.ErrNotFound
	}
	v.AuthorID = author.String
	v.ParentVersionID = parent.String
	v.ProducedByRunID = run.String
	return v, err
}

func (s *DatasetStore) ListVersions(ctx context.Context, datasetID string) ([]domain.DatasetVersion, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, dataset_id, seq, message, author_id, manifest_hash, parent_version_id, produced_by_run_id, created_at
		FROM dataset_versions WHERE dataset_id = $1 ORDER BY seq`, datasetID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.DatasetVersion
	for rows.Next() {
		v := domain.DatasetVersion{}
		var author, parent, run sql.NullString
		if err := rows.Scan(&v.ID, &v.DatasetID, &v.Seq, &v.Message, &author, &v.ManifestHash, &parent, &run, &v.CreatedAt); err != nil {
			return nil, err
		}
		v.AuthorID = author.String
		v.ParentVersionID = parent.String
		v.ProducedByRunID = run.String
		out = append(out, v)
	}
	return out, rows.Err()
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}
