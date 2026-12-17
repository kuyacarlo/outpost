package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/kuyacarlo/granary/internal/dataset"
	"github.com/kuyacarlo/granary/internal/domain"
	"github.com/kuyacarlo/granary/internal/jobs"
)

// fakeMeta implements dataset.MetadataStore in-memory for API tests.
type fakeMeta struct {
	datasets map[string]*domain.Dataset
	versions map[string][]domain.DatasetVersion
}

func newFakeMeta() *fakeMeta {
	return &fakeMeta{datasets: map[string]*domain.Dataset{}, versions: map[string][]domain.DatasetVersion{}}
}

func (f *fakeMeta) CreateDataset(_ context.Context, d *domain.Dataset) error {
	f.datasets[d.ID] = d
	return nil
}
func (f *fakeMeta) GetDataset(_ context.Context, id string) (*domain.Dataset, error) {
	d, ok := f.datasets[id]
	if !ok {
		return nil, dataset.ErrNotFound
	}
	return d, nil
}
func (f *fakeMeta) ListDatasets(_ context.Context, orgID string) ([]domain.Dataset, error) {
	var out []domain.Dataset
	for _, d := range f.datasets {
		if d.OrgID == orgID {
			out = append(out, *d)
		}
	}
	return out, nil
}
func (f *fakeMeta) CreateVersion(_ context.Context, v *domain.DatasetVersion) error {
	f.versions[v.DatasetID] = append(f.versions[v.DatasetID], *v)
	return nil
}
func (f *fakeMeta) GetVersion(_ context.Context, id string) (*domain.DatasetVersion, error) {
	for _, vs := range f.versions {
		for _, v := range vs {
			if v.ID == id {
				return &v, nil
			}
		}
	}
	return nil, dataset.ErrNotFound
}
func (f *fakeMeta) GetVersionBySeq(_ context.Context, datasetID string, seq int) (*domain.DatasetVersion, error) {
	for _, v := range f.versions[datasetID] {
		if v.Seq == seq {
			return &v, nil
		}
	}
	return nil, dataset.ErrNotFound
}
func (f *fakeMeta) ListVersions(_ context.Context, datasetID string) ([]domain.DatasetVersion, error) {
	return f.versions[datasetID], nil
}

type fakeBlobs struct{ data map[string][]byte }

func newFakeBlobs() *fakeBlobs { return &fakeBlobs{data: map[string][]byte{}} }
func (f *fakeBlobs) Put(b []byte) (string, error) {
	h := sha256hex(b)
	if _, ok := f.data[h]; !ok {
		f.data[h] = b
	}
	return h, nil
}
func (f *fakeBlobs) Get(hash string) ([]byte, error) { return f.data[hash], nil }

func newTestServer() *Server {
	ds := dataset.New(newFakeBlobs(), newFakeMeta())
	return New(ds, jobs.NewService(newMemJobStore()))
}

func doReq(t *testing.T, h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	var r *http.Request
	if body != "" {
		r = httptest.NewRequest(method, path, bytes.NewBufferString(body))
	} else {
		r = httptest.NewRequest(method, path, nil)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestCreateAndListDataset(t *testing.T) {
	s := newTestServer()
	h := s.Routes()

	w := doReq(t, h, "POST", "/api/v1/datasets", `{"orgId":"org-1","name":"wine","slug":"wine"}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create = %d, want 201; body=%s", w.Code, w.Body.String())
	}
	var created domain.Dataset
	json.Unmarshal(w.Body.Bytes(), &created)
	if created.ID == "" {
		t.Fatal("created dataset has no id")
	}

	w = doReq(t, h, "GET", "/api/v1/datasets?org=org-1", "")
	if w.Code != http.StatusOK {
		t.Fatalf("list = %d, want 200", w.Code)
	}
	var list []domain.Dataset
	json.Unmarshal(w.Body.Bytes(), &list)
	if len(list) != 1 || list[0].Name != "wine" {
		t.Fatalf("list = %+v, want [wine]", list)
	}
}

func TestCreateVersionAndDiff(t *testing.T) {
	s := newTestServer()
	h := s.Routes()

	// Create dataset.
	w := doReq(t, h, "POST", "/api/v1/datasets", `{"orgId":"org-1","name":"d","slug":"d"}`)
	var d domain.Dataset
	json.Unmarshal(w.Body.Bytes(), &d)

	// v1: two files.
	v1 := `{"message":"v1","files":{"a.csv":"AAAA","b.csv":"BBBB"}}`
	w = doReq(t, h, "POST", "/api/v1/datasets/"+d.ID+"/versions", v1)
	if w.Code != http.StatusCreated {
		t.Fatalf("v1 = %d, want 201; %s", w.Code, w.Body.String())
	}
	var vv1 domain.DatasetVersion
	json.Unmarshal(w.Body.Bytes(), &vv1)
	if vv1.Seq != 1 {
		t.Fatalf("v1 seq = %d, want 1", vv1.Seq)
	}

	// v2: a.csv changed, b.csv removed, c.csv added.
	v2 := `{"message":"v2","files":{"a.csv":"AAAA-changed","c.csv":"CCCC"}}`
	w = doReq(t, h, "POST", "/api/v1/datasets/"+d.ID+"/versions", v2)
	if w.Code != http.StatusCreated {
		t.Fatalf("v2 = %d, want 201; %s", w.Code, w.Body.String())
	}
	var vv2 domain.DatasetVersion
	json.Unmarshal(w.Body.Bytes(), &vv2)
	if vv2.Seq != 2 {
		t.Fatalf("v2 seq = %d, want 2", vv2.Seq)
	}

	// Diff v1 -> v2.
	w = doReq(t, h, "GET", "/api/v1/datasets/"+d.ID+"/versions/2/diff?from=1", "")
	if w.Code != http.StatusOK {
		t.Fatalf("diff = %d, want 200; %s", w.Code, w.Body.String())
	}
	var diff dataset.Diff
	json.Unmarshal(w.Body.Bytes(), &diff)
	if len(diff.Added) != 1 || diff.Added[0].Path != "c.csv" {
		t.Fatalf("added = %+v", diff.Added)
	}
	if len(diff.Removed) != 1 || diff.Removed[0].Path != "b.csv" {
		t.Fatalf("removed = %+v", diff.Removed)
	}
	if len(diff.Changed) != 1 || diff.Changed[0].Path != "a.csv" {
		t.Fatalf("changed = %+v", diff.Changed)
	}
	if diff.Unchanged != 0 {
		t.Fatalf("unchanged = %d, want 0", diff.Unchanged)
	}
}

func TestEnqueueAndClaimOverHTTP(t *testing.T) {
	s := newTestServer()
	h := s.Routes()

	w := doReq(t, h, "POST", "/api/v1/jobs",
		`{"kind":"pipeline","ref":"abc123","idempotencyKey":"ik-1","labels":["cpu"]}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("enqueue = %d, want 201; %s", w.Code, w.Body.String())
	}
	var job jobs.Job
	json.Unmarshal(w.Body.Bytes(), &job)
	if job.Status != jobs.StatusPending {
		t.Fatalf("status = %s, want pending", job.Status)
	}

	w = doReq(t, h, "POST", "/api/v1/runners/r-1/claim", `{"labels":["cpu"]}`)
	if w.Code != http.StatusOK {
		t.Fatalf("claim = %d, want 200; %s", w.Code, w.Body.String())
	}
	var got jobs.Job
	json.Unmarshal(w.Body.Bytes(), &got)
	if got.ID != job.ID {
		t.Fatalf("claimed %s, want %s", got.ID, job.ID)
	}
}

func TestClaimEmptyReturns204(t *testing.T) {
	s := newTestServer()
	h := s.Routes()
	w := doReq(t, h, "POST", "/api/v1/runners/r-1/claim", `{"labels":[]}`)
	if w.Code != http.StatusNoContent {
		t.Fatalf("empty claim = %d, want 204", w.Code)
	}
}

func TestRoutingValidation(t *testing.T) {
	s := newTestServer()
	h := s.Routes()
	// Unknown route should 404.
	w := doReq(t, h, "GET", "/nope", "")
	if w.Code != http.StatusNotFound {
		t.Fatalf("unknown route = %d, want 404", w.Code)
	}
}

func sha256hex(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}
