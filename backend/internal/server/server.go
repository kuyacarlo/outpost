// Package server exposes the offline-pipeline HTTP API.
package server

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"outpost/backend/internal/dag"
	"outpost/backend/internal/engine"
	"outpost/backend/internal/model"
	"outpost/backend/internal/store"
)

// Server routes HTTP requests to the store and engine.
type Server struct {
	Store     *store.Store
	Engine    *engine.Engine
	AuthToken string
}

// New creates a Server.
func New(st *store.Store, eng *engine.Engine, authToken string) *Server {
	return &Server{Store: st, Engine: eng, AuthToken: authToken}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func randomID(prefix string) string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return prefix + "-" + hex.EncodeToString(b)
}

// ServeHTTP implements the full API surface.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	escaped := r.URL.EscapedPath()
	if escaped == "/healthz" {
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		return
	}
	if escaped != "/api/v1" && !strings.HasPrefix(escaped, "/api/v1/") {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	if s.AuthToken != "" {
		header := r.Header.Get("Authorization")
		want := "Bearer " + s.AuthToken
		if subtle.ConstantTimeCompare([]byte(header), []byte(want)) != 1 {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
	}
	rawParts := strings.Split(strings.TrimPrefix(escaped, "/api/v1"), "/")
	parts := make([]string, 0, len(rawParts)-1)
	for _, p := range rawParts[1:] {
		if p == "" {
			continue
		}
		decoded, err := url.PathUnescape(p)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid path encoding")
			return
		}
		parts = append(parts, decoded)
	}
	if len(parts) == 0 {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	switch parts[0] {
	case "pipelines":
		s.routePipelines(w, r, parts[1:])
	case "runs":
		s.routeRuns(w, r, parts[1:])
	case "tables":
		s.routeTables(w, r, parts[1:])
	case "tasks":
		s.routeTasks(w, r, parts[1:])
	default:
		writeError(w, http.StatusNotFound, "not found")
	}
}

func (s *Server) routePipelines(w http.ResponseWriter, r *http.Request, parts []string) {
	switch len(parts) {
	case 0:
		switch r.Method {
		case http.MethodGet:
			list, err := s.Store.ListPipelines()
			if err != nil {
				writeError(w, http.StatusInternalServerError, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"pipelines": list})
		case http.MethodPost:
			s.createPipeline(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
	case 1:
		id := parts[0]
		switch r.Method {
		case http.MethodGet:
			p, err := s.Store.GetPipeline(id)
			if errors.Is(err, sql.ErrNoRows) {
				writeError(w, http.StatusNotFound, "pipeline not found")
				return
			}
			if err != nil {
				writeError(w, http.StatusInternalServerError, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, p)
		case http.MethodDelete:
			ok, err := s.Store.DeletePipeline(id)
			if err != nil {
				writeError(w, http.StatusInternalServerError, err.Error())
				return
			}
			if !ok {
				writeError(w, http.StatusNotFound, "pipeline not found")
				return
			}
			writeJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
	case 2:
		if parts[1] != "runs" || r.Method != http.MethodPost {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		s.createRun(w, r, parts[0])
	default:
		writeError(w, http.StatusNotFound, "not found")
	}
}

func decodeJSON(r *http.Request, dst any) error {
	body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if err != nil {
		return err
	}
	if len(bytesTrimSpace(body)) == 0 {
		return io.EOF
	}
	return json.Unmarshal(body, dst)
}

func bytesTrimSpace(b []byte) []byte {
	return []byte(strings.TrimSpace(string(b)))
}

func (s *Server) createPipeline(w http.ResponseWriter, r *http.Request) {
	var spec model.PipelineSpec
	if err := decodeJSON(r, &spec); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if spec.ID == "" {
		spec.ID = dag.DeriveID(spec.Name)
	}
	if err := dag.Validate(spec); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	p, created, err := s.Store.UpsertPipeline(spec)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, p)
}

func (s *Server) createRun(w http.ResponseWriter, r *http.Request, pipelineID string) {
	var body struct {
		Payload map[string]any `json:"payload"`
	}
	if err := decodeJSON(r, &body); err != nil && !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	p, err := s.Store.GetPipeline(pipelineID)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "pipeline not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	order, err := dag.Order(p.PipelineSpec)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	runID := randomID("run")
	run, err := s.Store.CreateRun(runID, pipelineID, body.Payload, p.PipelineSpec, order)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.Engine.StartRun(runID)
	writeJSON(w, http.StatusAccepted, map[string]string{
		"run_id":      run.ID,
		"pipeline_id": pipelineID,
		"status":      "queued",
	})
}

func (s *Server) routeRuns(w http.ResponseWriter, r *http.Request, parts []string) {
	switch len(parts) {
	case 0:
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		limit := 20
		if raw := r.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		runs, err := s.Store.ListRuns(limit)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"runs": runs})
	case 1:
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		run, err := s.Store.GetRun(parts[0])
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "run not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, run)
	case 2:
		if parts[1] != "cancel" || r.Method != http.MethodPost {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		ok, err := s.Store.CancelRun(parts[0])
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "run not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if !ok {
			writeError(w, http.StatusConflict, "run is not cancellable")
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"id": parts[0], "status": "cancelled"})
	default:
		writeError(w, http.StatusNotFound, "not found")
	}
}

func (s *Server) routeTables(w http.ResponseWriter, r *http.Request, parts []string) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	switch len(parts) {
	case 0:
		tables, err := s.Store.ListTables()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"tables": tables})
	case 1:
		table, err := s.Store.PreviewTable(parts[0])
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "table not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, table)
	default:
		// Table names may contain dots encoded as path segments.
		writeError(w, http.StatusNotFound, "not found")
	}
}

func (s *Server) routeTasks(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	if parts[0] == "dispatch" && len(parts) == 1 {
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		var body struct {
			PipelineID string         `json:"pipeline_id"`
			TaskName   string         `json:"task_name"`
			Payload    map[string]any `json:"payload"`
		}
		if err := decodeJSON(r, &body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		if body.PipelineID == "" || body.TaskName == "" {
			writeError(w, http.StatusBadRequest, "pipeline_id and task_name are required")
			return
		}
		id := randomID("task")
		rec, err := s.Store.CreateDispatchedTask(id, body.PipelineID, body.TaskName, body.Payload)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		s.Engine.StartDispatchedTask(id)
		writeJSON(w, http.StatusAccepted, map[string]string{
			"status":   "queued",
			"task_id":  rec.ID,
			"pipeline": rec.PipelineID,
			"task":     rec.TaskName,
		})
		return
	}
	if len(parts) != 1 {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	id := parts[0]
	switch r.Method {
	case http.MethodGet:
		rec, err := s.Store.GetDispatchedTask(id)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "task not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, rec)
	case http.MethodDelete:
		ok, err := s.Store.CancelDispatchedTask(id)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "task not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if !ok {
			writeError(w, http.StatusConflict, "task is already terminal")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"terminated": true, "task_id": id})
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}
