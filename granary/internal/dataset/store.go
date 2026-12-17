package dataset

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"

	"github.com/kuyacarlo/granary/internal/domain"
)

var ErrNotFound = errors.New("dataset: not found")

// Store is the dataset versioning service. It composes CAS blobs (files and
// manifests) with a metadata repository (the DB) to implement the dataset
// repo half of Granary.
type Store struct {
	blobs BlobStore
	meta  MetadataStore
}

// BlobStore is the minimal CAS surface the dataset service needs. Implemented
// by cas.Store.
type BlobStore interface {
	Put(data []byte) (string, error)
	Get(hash string) ([]byte, error)
}

// MetadataStore is the dataset persistence surface, backed by Postgres.
type MetadataStore interface {
	CreateDataset(ctx context.Context, d *domain.Dataset) error
	GetDataset(ctx context.Context, id string) (*domain.Dataset, error)
	ListDatasets(ctx context.Context, orgID string) ([]domain.Dataset, error)
	CreateVersion(ctx context.Context, v *domain.DatasetVersion) error
	GetVersion(ctx context.Context, id string) (*domain.DatasetVersion, error)
	GetVersionBySeq(ctx context.Context, datasetID string, seq int) (*domain.DatasetVersion, error)
	ListVersions(ctx context.Context, datasetID string) ([]domain.DatasetVersion, error)
}

func New(blobs BlobStore, meta MetadataStore) *Store {
	return &Store{blobs: blobs, meta: meta}
}

// CreateDataset records a new dataset with no versions.
func (s *Store) CreateDataset(ctx context.Context, d *domain.Dataset) error {
	return s.meta.CreateDataset(ctx, d)
}

// Get returns a dataset by id.
func (s *Store) Get(ctx context.Context, id string) (*domain.Dataset, error) {
	return s.meta.GetDataset(ctx, id)
}

// List returns datasets for an org.
func (s *Store) List(ctx context.Context, orgID string) ([]domain.Dataset, error) {
	return s.meta.ListDatasets(ctx, orgID)
}

// Versions returns all versions of a dataset.
func (s *Store) Versions(ctx context.Context, datasetID string) ([]domain.DatasetVersion, error) {
	return s.meta.ListVersions(ctx, datasetID)
}

// VersionBySeq returns a specific version.
func (s *Store) VersionBySeq(ctx context.Context, datasetID string, seq int) (*domain.DatasetVersion, error) {
	return s.meta.GetVersionBySeq(ctx, datasetID, seq)
}

// UploadFile adds a single file to the blob store, returning its hash. It does
// not touch versioning — the caller accumulates files into a manifest.
func (s *Store) UploadFile(data []byte) (string, error) {
	return s.blobs.Put(data)
}

// CreateVersion builds a manifest from the uploaded files and records a new
// sequential version. files is path → raw bytes. Dedup is implicit: identical
// file bytes hash to the same CAS blob across versions.
func (s *Store) CreateVersion(ctx context.Context, d *domain.Dataset, message string, authorID string, files map[string][]byte) (*domain.DatasetVersion, error) {
	entries := make([]domain.ManifestEntry, 0, len(files))
	for path, data := range files {
		hash, err := s.blobs.Put(data)
		if err != nil {
			return nil, fmt.Errorf("dataset: put %s: %w", path, err)
		}
		entries = append(entries, domain.ManifestEntry{Path: path, Hash: hash, Size: int64(len(data))})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Path < entries[j].Path })

	manifest := domain.Manifest{Entries: entries}
	raw, err := json.Marshal(manifest)
	if err != nil {
		return nil, fmt.Errorf("dataset: marshal manifest: %w", err)
	}
	manifestHash, err := s.blobs.Put(raw)
	if err != nil {
		return nil, fmt.Errorf("dataset: store manifest: %w", err)
	}

	prev, _ := s.meta.GetVersionBySeq(ctx, d.ID, d.LatestSeq)
	v := &domain.DatasetVersion{
		ID:              newID(),
		DatasetID:       d.ID,
		Seq:             d.LatestSeq + 1,
		Message:         message,
		AuthorID:        authorID,
		ManifestHash:    manifestHash,
		ParentVersionID: "",
	}
	if prev != nil {
		v.ParentVersionID = prev.ID
	}
	if err := s.meta.CreateVersion(ctx, v); err != nil {
		return nil, err
	}
	d.LatestSeq = v.Seq
	return v, nil
}

// Diff describes what changed between two versions. Changed files report both
// hashes (they differ by construction of CAS).
type Diff struct {
	Added     []domain.ManifestEntry `json:"added"`
	Removed   []domain.ManifestEntry `json:"removed"`
	Changed   []ChangedFile          `json:"changed"`
	Unchanged int                    `json:"unchanged"`
}

type ChangedFile struct {
	Path string `json:"path"`
	From string `json:"from"`
	To   string `json:"to"`
}

// Diff computes the file-level diff between two versions.
func (s *Store) Diff(ctx context.Context, from, to *domain.DatasetVersion) (*Diff, error) {
	fromM, err := s.loadManifest(from.ManifestHash)
	if err != nil {
		return nil, err
	}
	toM, err := s.loadManifest(to.ManifestHash)
	if err != nil {
		return nil, err
	}
	fromByPath := make(map[string]domain.ManifestEntry, len(fromM.Entries))
	for _, e := range fromM.Entries {
		fromByPath[e.Path] = e
	}
	d := &Diff{}
	for _, e := range toM.Entries {
		f, ok := fromByPath[e.Path]
		if !ok {
			d.Added = append(d.Added, e)
			continue
		}
		delete(fromByPath, e.Path)
		if f.Hash == e.Hash {
			d.Unchanged++
		} else {
			d.Changed = append(d.Changed, ChangedFile{Path: e.Path, From: f.Hash, To: e.Hash})
		}
	}
	for _, e := range fromByPath {
		d.Removed = append(d.Removed, e)
	}
	sort.Slice(d.Added, func(i, j int) bool { return d.Added[i].Path < d.Added[j].Path })
	sort.Slice(d.Removed, func(i, j int) bool { return d.Removed[i].Path < d.Removed[j].Path })
	sort.Slice(d.Changed, func(i, j int) bool { return d.Changed[i].Path < d.Changed[j].Path })
	return d, nil
}

func (s *Store) loadManifest(hash string) (*domain.Manifest, error) {
	raw, err := s.blobs.Get(hash)
	if err != nil {
		return nil, fmt.Errorf("dataset: get manifest %s: %w", hash, err)
	}
	var m domain.Manifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, fmt.Errorf("dataset: unmarshal manifest %s: %w", hash, err)
	}
	return &m, nil
}
