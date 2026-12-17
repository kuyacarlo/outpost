package api

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/kuyacarlo/granary/internal/dataset"
	"github.com/kuyacarlo/granary/internal/domain"
	"github.com/kuyacarlo/granary/internal/jobs"
)

// Server wires services to HTTP routes.
type Server struct {
	datasets *dataset.Store
	jobs     *jobs.Service
	now      func() time.Time
}

func New(datasets *dataset.Store, jobsSvc *jobs.Service) *Server {
	return &Server{datasets: datasets, jobs: jobsSvc, now: time.Now}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	// Datasets
	mux.HandleFunc("POST /api/v1/datasets", s.handleCreateDataset)
	mux.HandleFunc("GET /api/v1/datasets", s.handleListDatasets)
	mux.HandleFunc("POST /api/v1/datasets/{id}/versions", s.handleCreateVersion)
	mux.HandleFunc("GET /api/v1/datasets/{id}/versions", s.handleListVersions)
	mux.HandleFunc("GET /api/v1/datasets/{id}/versions/{seq}/diff", s.handleDiff)

	// Jobs
	mux.HandleFunc("POST /api/v1/jobs", s.handleEnqueueJob)
	mux.HandleFunc("POST /api/v1/runners/{id}/claim", s.handleClaim)

	return withLogging(mux)
}

// ---- dataset handlers ----

func (s *Server) handleCreateDataset(w http.ResponseWriter, r *http.Request) {
	var d domain.Dataset
	if err := json.NewDecoder(r.Body).Decode(&d); err != nil {
		writeError(w, http.StatusBadRequest, "invalid body")
		return
	}
	d.ID = newID()
	if err := s.datasets.CreateDataset(r.Context(), &d); err != nil {
		log.Printf("create dataset: %v", err)
		writeError(w, http.StatusInternalServerError, "create failed")
		return
	}
	writeJSON(w, http.StatusCreated, d)
}

func (s *Server) handleListDatasets(w http.ResponseWriter, r *http.Request) {
	orgID := r.URL.Query().Get("org")
	if orgID == "" {
		writeError(w, http.StatusBadRequest, "org query param required")
		return
	}
	list, err := s.datasets.List(r.Context(), orgID)
	if err != nil {
		log.Printf("list datasets: %v", err)
		writeError(w, http.StatusInternalServerError, "list failed")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) handleCreateVersion(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")
	d, err := s.datasets.Get(ctx, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "dataset not found")
		return
	}
	// Upload model: JSON map path → raw UTF-8 file content. Binary uploads
	// (parquet, images) are a follow-up using multipart with explicit content
	// types; text JSON keeps the v1 API uniform and testable.
	var body struct {
		Message string            `json:"message"`
		Files   map[string]string `json:"files"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid body")
		return
	}
	files := make(map[string][]byte, len(body.Files))
	for path, content := range body.Files {
		files[path] = []byte(content)
	}
	v, err := s.datasets.CreateVersion(ctx, d, body.Message, "", files)
	if err != nil {
		log.Printf("create version: %v", err)
		writeError(w, http.StatusInternalServerError, "version failed")
		return
	}
	writeJSON(w, http.StatusCreated, v)
}

func (s *Server) handleListVersions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")
	versions, err := s.datasets.Versions(ctx, id)
	if err != nil {
		log.Printf("list versions: %v", err)
		writeError(w, http.StatusInternalServerError, "list failed")
		return
	}
	writeJSON(w, http.StatusOK, versions)
}

func (s *Server) handleDiff(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")
	seq := r.PathValue("seq")
	from := r.URL.Query().Get("from")

	to, err := s.datasets.VersionBySeq(ctx, id, parseSeq(seq))
	if err != nil {
		writeError(w, http.StatusNotFound, "version not found")
		return
	}
	var base *domain.DatasetVersion
	if from == "" {
		base, err = s.datasets.VersionBySeq(ctx, id, to.Seq-1)
	} else {
		base, err = s.datasets.VersionBySeq(ctx, id, parseSeq(from))
	}
	if err != nil {
		writeError(w, http.StatusNotFound, "base version not found")
		return
	}
	diff, err := s.datasets.Diff(ctx, base, to)
	if err != nil {
		log.Printf("diff: %v", err)
		writeError(w, http.StatusInternalServerError, "diff failed")
		return
	}
	writeJSON(w, http.StatusOK, diff)
}

// ---- job handlers ----

func (s *Server) handleEnqueueJob(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind           jobs.JobKind `json:"kind"`
		Ref            string       `json:"ref"`
		IdempotencyKey string       `json:"idempotencyKey"`
		PipelineID     string       `json:"pipelineId"`
		Labels         []string     `json:"labels"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid body")
		return
	}
	j, err := s.jobs.Enqueue(r.Context(), body.Kind, body.Ref, body.IdempotencyKey, body.PipelineID, body.Labels)
	if err != nil {
		log.Printf("enqueue: %v", err)
		writeError(w, http.StatusInternalServerError, "enqueue failed")
		return
	}
	writeJSON(w, http.StatusCreated, j)
}

func (s *Server) handleClaim(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	runnerID := r.PathValue("id")
	var body struct {
		Labels []string `json:"labels"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	j, err := s.jobs.Claim(ctx, runnerID, body.Labels)
	if err == jobs.ErrNoJobAvailable {
		writeJSON(w, http.StatusNoContent, nil)
		return
	}
	if err != nil {
		log.Printf("claim: %v", err)
		writeError(w, http.StatusInternalServerError, "claim failed")
		return
	}
	writeJSON(w, http.StatusOK, j)
}

// ---- helpers ----

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if v == nil {
		return
	}
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func parseSeq(s string) int {
	var n int
	// best-effort; callers treat 0 as "missing"
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0
		}
		n = n*10 + int(c-'0')
	}
	return n
}

func newID() string { return "t-" + time.Now().UTC().Format("20060102150405.000000000") }

type loggingWriter struct {
	http.ResponseWriter
	status int
}

func (lw *loggingWriter) WriteHeader(code int) {
	lw.status = code
	lw.ResponseWriter.WriteHeader(code)
}

func withLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		lw := &loggingWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(lw, r)
		log.Printf("%s %s -> %d (%s)", r.Method, r.URL.Path, lw.status, time.Since(start))
	})
}

var _ = context.Background
