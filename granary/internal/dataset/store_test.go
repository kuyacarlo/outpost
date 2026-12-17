package dataset

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sort"
	"testing"

	"github.com/kuyacarlo/granary/internal/domain"
)

var errNotFound = errors.New("not found")

func sha256hex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// memoryBlobs is a CAS double backed by a map — enough to exercise the
// versioning logic without touching disk.
type memoryBlobs struct {
	data map[string][]byte
}

func newMemoryBlobs() *memoryBlobs { return &memoryBlobs{data: map[string][]byte{}} }

func (m *memoryBlobs) Put(data []byte) (string, error) {
	h := sha256hex(data)
	if _, ok := m.data[h]; !ok {
		m.data[h] = data
	}
	return h, nil
}

func (m *memoryBlobs) Get(hash string) ([]byte, error) {
	return m.data[hash], nil
}

// memoryMeta is a MetadataStore double.
type memoryMeta struct {
	datasets map[string]*domain.Dataset
	versions map[string][]domain.DatasetVersion
	seq      map[string]int
}

func newMemoryMeta() *memoryMeta {
	return &memoryMeta{datasets: map[string]*domain.Dataset{}, versions: map[string][]domain.DatasetVersion{}, seq: map[string]int{}}
}

func (m *memoryMeta) CreateDataset(_ context.Context, d *domain.Dataset) error {
	m.datasets[d.ID] = d
	return nil
}

func (m *memoryMeta) GetDataset(_ context.Context, id string) (*domain.Dataset, error) {
	d, ok := m.datasets[id]
	if !ok {
		return nil, errNotFound
	}
	return d, nil
}

func (m *memoryMeta) ListDatasets(_ context.Context, orgID string) ([]domain.Dataset, error) {
	out := []domain.Dataset{}
	for _, d := range m.datasets {
		if d.OrgID == orgID {
			out = append(out, *d)
		}
	}
	return out, nil
}

func (m *memoryMeta) CreateVersion(_ context.Context, v *domain.DatasetVersion) error {
	m.versions[v.DatasetID] = append(m.versions[v.DatasetID], *v)
	if v.Seq > m.seq[v.DatasetID] {
		m.seq[v.DatasetID] = v.Seq
	}
	return nil
}

func (m *memoryMeta) GetVersion(_ context.Context, id string) (*domain.DatasetVersion, error) {
	for _, vs := range m.versions {
		for _, v := range vs {
			if v.ID == id {
				return &v, nil
			}
		}
	}
	return nil, errNotFound
}

func (m *memoryMeta) GetVersionBySeq(_ context.Context, datasetID string, seq int) (*domain.DatasetVersion, error) {
	for _, v := range m.versions[datasetID] {
		if v.Seq == seq {
			return &v, nil
		}
	}
	return nil, errNotFound
}

func (m *memoryMeta) ListVersions(_ context.Context, datasetID string) ([]domain.DatasetVersion, error) {
	return m.versions[datasetID], nil
}

func newTestStore() *Store {
	return New(newMemoryBlobs(), newMemoryMeta())
}

func TestCreateVersionSequentialAndParented(t *testing.T) {
	ctx := context.Background()
	s := newTestStore()
	d := &domain.Dataset{ID: "ds-1", OrgID: "org-1", Name: "wine", Slug: "wine"}

	v1, err := s.CreateVersion(ctx, d, "initial", "u1", map[string][]byte{"a.csv": []byte("a,b\n1,2")})
	if err != nil {
		t.Fatalf("CreateVersion v1: %v", err)
	}
	if v1.Seq != 1 || v1.ParentVersionID != "" {
		t.Fatalf("v1 seq=%d parent=%q want 1, empty", v1.Seq, v1.ParentVersionID)
	}
	if d.LatestSeq != 1 {
		t.Fatalf("dataset LatestSeq=%d want 1", d.LatestSeq)
	}

	v2, err := s.CreateVersion(ctx, d, "added column", "u1", map[string][]byte{"a.csv": []byte("a,b,c\n1,2,3")})
	if err != nil {
		t.Fatalf("CreateVersion v2: %v", err)
	}
	if v2.Seq != 2 || v2.ParentVersionID != v1.ID {
		t.Fatalf("v2 seq=%d parent=%q want 2, %q", v2.Seq, v2.ParentVersionID, v1.ID)
	}
}

func TestCASDedupAcrossVersions(t *testing.T) {
	ctx := context.Background()
	s := newTestStore()
	d := &domain.Dataset{ID: "ds-2", OrgID: "org-1", Name: "share", Slug: "share"}

	unchanged := []byte("shared bytes stay shared")
	files := map[string][]byte{"keep.csv": unchanged, "meta.json": []byte("v1")}
	if _, err := s.CreateVersion(ctx, d, "v1", "u1", files); err != nil {
		t.Fatalf("v1: %v", err)
	}
	// Only keep.csv is re-uploaded in v2; same content, same hash.
	files2 := map[string][]byte{"keep.csv": unchanged, "new.csv": []byte("v2")}
	if _, err := s.CreateVersion(ctx, d, "v2", "u1", files2); err != nil {
		t.Fatalf("v2: %v", err)
	}

	// Blob store must hold exactly 5 blobs: keep.csv, meta.json, new.csv,
	// plus one manifest per version (v1 and v2 manifests differ).
	blobs := s.blobs.(*memoryBlobs)
	if len(blobs.data) != 5 {
		t.Fatalf("expected 5 unique blobs after dedup, got %d", len(blobs.data))
	}
}

func TestDiffAddedRemovedChanged(t *testing.T) {
	ctx := context.Background()
	s := newTestStore()
	d := &domain.Dataset{ID: "ds-3", OrgID: "org-1", Name: "diff", Slug: "diff"}

	v1, _ := s.CreateVersion(ctx, d, "v1", "u1", map[string][]byte{
		"same.csv": []byte("same"),
		"gone.csv": []byte("delete me"),
		"edit.csv": []byte("old"),
	})
	v2, _ := s.CreateVersion(ctx, d, "v2", "u1", map[string][]byte{
		"same.csv":  []byte("same"),
		"added.csv": []byte("new"),
		"edit.csv":  []byte("new"),
	})

	diff, err := s.Diff(ctx, v1, v2)
	if err != nil {
		t.Fatalf("Diff: %v", err)
	}
	if len(diff.Added) != 1 || diff.Added[0].Path != "added.csv" {
		t.Fatalf("added = %+v, want [added.csv]", diff.Added)
	}
	if len(diff.Removed) != 1 || diff.Removed[0].Path != "gone.csv" {
		t.Fatalf("removed = %+v, want [gone.csv]", diff.Removed)
	}
	if len(diff.Changed) != 1 || diff.Changed[0].Path != "edit.csv" {
		t.Fatalf("changed = %+v, want [edit.csv]", diff.Changed)
	}
	if diff.Unchanged != 1 {
		t.Fatalf("unchanged = %d, want 1", diff.Unchanged)
	}
}

func TestListDatasetsSortedByOrg(t *testing.T) {
	ctx := context.Background()
	s := newTestStore()
	meta := s.meta.(*memoryMeta)
	meta.datasets["a"] = &domain.Dataset{ID: "a", OrgID: "org-1", Name: "A"}
	meta.datasets["b"] = &domain.Dataset{ID: "b", OrgID: "org-1", Name: "B"}
	meta.datasets["c"] = &domain.Dataset{ID: "c", OrgID: "org-2", Name: "C"}

	list, err := s.meta.ListDatasets(ctx, "org-1")
	if err != nil {
		t.Fatalf("ListDatasets: %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("len = %d, want 2", len(list))
	}
	names := []string{list[0].Name, list[1].Name}
	sort.Strings(names)
	if names[0] != "A" || names[1] != "B" {
		t.Fatalf("names = %v, want [A B]", names)
	}
}
