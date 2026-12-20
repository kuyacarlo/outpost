// Package consoleapi serves the local Outpost console API contract.
package consoleapi

import (
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"outpost/backend/internal/engine"
	"outpost/backend/internal/model"
	"outpost/backend/internal/store"
)

//go:embed fixtures.json
var fixtureJSON []byte

const (
	cookieName     = "outpost_session"
	maxBodyBytes   = 2 * 1024 * 1024
	defaultLockout = 15 * time.Minute
)

type fixtureDoc struct {
	Auth      map[string]any `json:"auth"`
	Common    map[string]any `json:"common"`
	Overview  map[string]any `json:"overview"`
	Pipelines map[string]any `json:"pipelines"`
	Notebooks map[string]any `json:"notebooks"`
	Tables    map[string]any `json:"tables"`
	Sync      map[string]any `json:"sync"`
	Settings  map[string]any `json:"settings"`
}

// API implements the console-facing /api/* routes and persists mutable state
// in a SQLite table shared with the pipeline engine.
type API struct {
	fx        fixtureDoc
	kv        *kv
	runMu     sync.Mutex
	runSeq    int64
	now       func() time.Time
	defaultWl []map[string]any
	st        *store.Store
	eng       *engine.Engine
	dataDir   string
}

type kv struct {
	mu sync.Mutex
	db *sql.DB
}

func newKV(db *sql.DB) (*kv, error) {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS console_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`); err != nil {
		return nil, err
	}
	return &kv{db: db}, nil
}

func (k *kv) get(key string, fallback any) (any, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	var raw string
	err := k.db.QueryRow(`SELECT value FROM console_kv WHERE key = ?`, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		if fallback == nil {
			return nil, nil
		}
		if err := k.setLocked(key, fallback); err != nil {
			return nil, err
		}
		return cloneValue(fallback), nil
	}
	if err != nil {
		return nil, err
	}
	var value any
	if err := json.Unmarshal([]byte(raw), &value); err != nil {
		return nil, err
	}
	return value, nil
}

func (k *kv) set(key string, value any) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	return k.setLocked(key, value)
}

func (k *kv) setLocked(key string, value any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = k.db.Exec(`INSERT INTO console_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, string(encoded))
	return err
}

// New creates the console API and seeds fixture defaults. When st and eng are
// provided, pipelines/tables/runs are bridged to the real engine.
func New(st *store.Store, eng *engine.Engine, dataDir string) (*API, error) {
	var fx fixtureDoc
	if err := json.Unmarshal(fixtureJSON, &fx); err != nil {
		return nil, fmt.Errorf("load console fixtures: %w", err)
	}
	storeKV, err := newKV(st.DB())
	if err != nil {
		return nil, err
	}
	a := &API{
		fx:       fx,
		kv:       storeKV,
		now:      time.Now,
		runSeq:   0,
		st:       st,
		eng:      eng,
		dataDir:  dataDir,
		defaultWl: []map[string]any{
			{"id": "admin", "title": "Create the admin account", "detail": "Done on first boot.", "done": true, "href": "/settings/account", "linkLabel": "Open settings"},
			{"id": "source", "title": "Connect a survey form source", "detail": "Point the node at your form server or drop an export file.", "done": false, "href": "/pipelines", "linkLabel": "Open pipelines"},
			{"id": "block", "title": "Write your first block", "detail": "A SQL or Python file that cleans one table.", "done": false, "href": "/pipelines", "linkLabel": "Open pipelines"},
			{"id": "sync-target", "title": "Add a hub or a USB drive", "detail": "Where snapshots go when a link appears.", "done": false, "href": "/sync", "linkLabel": "Open sync"},
			{"id": "backups", "title": "Set up backups", "detail": "Pick a drive and run a restore test.", "done": false, "href": "/settings/backups", "linkLabel": "Open backups"},
		},
	}
	if err := a.seedDefaults(); err != nil {
		return nil, err
	}
	if a.eng != nil {
		a.seedDemoData()
	}
	return a, nil
}

func (a *API) seedDefaults() error {
	fx := a.fx
	defaults := map[string]any{
		"users":       fx.Auth["users"],
		"sessions":    []any{},
		"auth":        map[string]any{"failedAttempts": 0, "lockedUntil": 0, "resetCodeUsed": false, "adminCreated": false},
		"pipelines":   fx.Pipelines["pipelines"],
		"notebooks":   fx.Notebooks["notebooks"],
		"tables":      fx.Tables["tables"],
		"catalog":     fx.Tables["catalogTree"],
		"runs":        fx.Overview["runTimeline"],
		"modules":     fx.Settings["modules"],
		"apiTokens":   fx.Settings["apiTokens"],
		"errorLog":    fx.Settings["errorLog"],
		"sync":        map[string]any{"targets": fx.Sync["syncTargets"], "queue": fx.Sync["syncQueue"], "history": fx.Sync["syncHistory"], "neverSynced": fx.Sync["neverSynced"], "retries": 0},
		"welcomeDone": []any{},
	}
	for key, value := range defaults {
		existing, err := a.kv.get(key, nil)
		if err != nil {
			return err
		}
		if existing == nil {
			if err := a.kv.set(key, value); err != nil {
				return err
			}
		}
	}
	return nil
}

func cloneValue(v any) any {
	b, err := json.Marshal(v)
	if err != nil {
		return v
	}
	var out any
	if err := json.Unmarshal(b, &out); err != nil {
		return v
	}
	return out
}

func asMap(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

func asSlice(v any) []any {
	s, _ := v.([]any)
	return s
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

func asBool(v any) bool {
	b, _ := v.(bool)
	return b
}

func asInt(v any) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	case json.Number:
		i, _ := n.Int64()
		return int(i)
	default:
		return 0
	}
}

func (a *API) nowIso() string {
	return a.now().UTC().Format("2006-01-02T15:04:05.000Z07:00")
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeData(w http.ResponseWriter, status int, value any, headers ...map[string]string) {
	for _, h := range headers {
		for k, v := range h {
			w.Header().Set(k, v)
		}
	}
	writeJSON(w, status, map[string]any{"data": value})
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{"message": message})
}

func writeFixture(w http.ResponseWriter, status int, v any) {
	writeJSON(w, status, cloneValue(v))
}

func (a *API) fail(w http.ResponseWriter, err error) {
	writeError(w, http.StatusInternalServerError, err.Error())
}

func readBody(r *http.Request) (map[string]any, error) {
	if r.Body == nil {
		return map[string]any{}, nil
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxBodyBytes+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxBodyBytes {
		return nil, fmt.Errorf("payload too large")
	}
	if strings.TrimSpace(string(raw)) == "" {
		return map[string]any{}, nil
	}
	var body map[string]any
	if err := json.Unmarshal(raw, &body); err != nil {
		return nil, fmt.Errorf("invalid json")
	}
	if body == nil {
		body = map[string]any{}
	}
	return body, nil
}

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return strings.Repeat("0", n*2)
	}
	return hex.EncodeToString(b)
}

func randomTokenID(prefix string) string {
	return prefix + "-" + randomHex(8)
}

func (a *API) currentSession(r *http.Request) (map[string]any, error) {
	cookie, err := r.Cookie(cookieName)
	if err != nil || cookie.Value == "" {
		return nil, nil
	}
	rawSessions, err := a.kv.get("sessions", []any{})
	if err != nil {
		return nil, err
	}
	sessions := asSlice(rawSessions)
	var found map[string]any
	for _, item := range sessions {
		s := asMap(item)
		if asString(s["id"]) != cookie.Value {
			continue
		}
		if expires := asString(s["expiresAt"]); expires != "" {
			if t, err := time.Parse(time.RFC3339Nano, expires); err == nil && t.Before(a.now()) {
				filtered := make([]any, 0, len(sessions))
				for _, other := range sessions {
					if asString(asMap(other)["id"]) != cookie.Value {
						filtered = append(filtered, other)
					}
				}
				if err := a.kv.set("sessions", filtered); err != nil {
					return nil, err
				}
				return nil, nil
			}
		}
		found = s
		break
	}
	return found, nil
}

func (a *API) currentUser(r *http.Request) (map[string]any, error) {
	session, err := a.currentSession(r)
	if err != nil || session == nil {
		return nil, err
	}
	usersRaw, err := a.kv.get("users", []any{})
	if err != nil {
		return nil, err
	}
	userID := asString(session["userId"])
	for _, item := range asSlice(usersRaw) {
		u := asMap(item)
		if asString(u["id"]) == userID {
			return u, nil
		}
	}
	return nil, nil
}

func (a *API) createSession(r *http.Request, user map[string]any) (map[string]any, error) {
	rawSessions, err := a.kv.get("sessions", []any{})
	if err != nil {
		return nil, err
	}
	list := make([]any, 0, len(asSlice(rawSessions))+1)
	for _, item := range asSlice(rawSessions) {
		s := asMap(item)
		copy := make(map[string]any, len(s)+1)
		for k, v := range s {
			copy[k] = v
		}
		copy["current"] = false
		list = append(list, copy)
	}
	now := a.now().UTC()
	session := map[string]any{
		"id":        "sess-" + randomHex(16),
		"userId":    asString(user["id"]),
		"createdAt": now.Format("2006-01-02T15:04:05.000Z07:00"),
		"expiresAt": now.Add(24 * time.Hour).Format("2006-01-02T15:04:05.000Z07:00"),
		"ip":        r.RemoteAddr,
		"userAgent": r.UserAgent(),
		"current":   true,
	}
	list = append(list, session)
	if err := a.kv.set("sessions", list); err != nil {
		return nil, err
	}
	return session, nil
}

func cookieHeader(sid string) string {
	return fmt.Sprintf("%s=%s; Path=/; HttpOnly; SameSite=Lax", cookieName, sid)
}

func clearCookieHeader() string {
	return fmt.Sprintf("%s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0", cookieName)
}

func (a *API) recordPipelineRun(pipelineID string) (map[string]any, map[string]any, error) {
	a.runMu.Lock()
	a.runSeq++
	seq := a.runSeq
	a.runMu.Unlock()

	rawPipelines, err := a.kv.get("pipelines", []any{})
	if err != nil {
		return nil, nil, err
	}
	pipelines := asSlice(rawPipelines)
	var pipeline map[string]any
	for _, item := range pipelines {
		p := asMap(item)
		if asString(p["id"]) == pipelineID {
			pipeline = p
			break
		}
	}
	if pipeline == nil {
		return nil, nil, nil
	}
	startedAt := a.nowIso()
	lastRun := asMap(pipeline["lastRun"])
	snapshot := asInt(lastRun["snapshot"]) + 1
	pipeline["lastRun"] = map[string]any{
		"status":     "passed",
		"startedAt":  startedAt,
		"durationMs": 900,
		"snapshot":   snapshot,
	}
	if err := a.kv.set("pipelines", pipelines); err != nil {
		return nil, nil, err
	}
	rawRuns, err := a.kv.get("runs", []any{})
	if err != nil {
		return nil, nil, err
	}
	run := map[string]any{
		"id":         fmt.Sprintf("r-%d-%d", a.now().UnixMilli(), seq),
		"pipeline":   pipelineID,
		"trigger":    "manual",
		"startedAt":  startedAt,
		"durationMs": 900,
		"status":     "passed",
		"snapshot":   snapshot,
	}
	runs := append([]any{run}, asSlice(rawRuns)...)
	if err := a.kv.set("runs", runs); err != nil {
		return nil, nil, err
	}
	return run, pipeline, nil
}

func (a *API) welcomeSteps() ([]any, error) {
	rawDone, err := a.kv.get("welcomeDone", []any{})
	if err != nil {
		return nil, err
	}
	done := map[string]bool{}
	for _, item := range asSlice(rawDone) {
		done[asString(item)] = true
	}
	steps := make([]any, 0, len(a.defaultWl))
	for _, base := range a.defaultWl {
		step := make(map[string]any, len(base))
		for k, v := range base {
			step[k] = v
		}
		if asString(step["id"]) == "admin" {
			step["done"] = true
		} else {
			step["done"] = done[asString(step["id"])]
		}
		steps = append(steps, step)
	}
	return steps, nil
}

// ServeHTTP routes /api/* requests.
func (a *API) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api")
	parts := splitPath(path)
	if len(parts) == 0 {
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	resource := parts[0]
	rest := parts[1:]
	method := r.Method

	if resource == "healthz" && len(rest) == 0 {
		if method != http.MethodGet && method != http.MethodHead {
			writeError(w, http.StatusMethodNotAllowed, "Method not allowed")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
		return
	}

	if resource == "auth" {
		a.handleAuth(w, r, rest)
		return
	}
	if resource == "meta" && len(rest) == 0 && method == http.MethodGet {
		writeData(w, http.StatusOK, a.fx.Common["common"])
		return
	}
	if resource == "overview" && len(rest) == 0 && method == http.MethodGet {
		runs, err := a.kv.get("runs", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		runsSlice := asSlice(runs)
		recent := runsSlice
		if len(recent) > 8 {
			recent = recent[:8]
		}
		writeData(w, http.StatusOK, map[string]any{
			"runs":       runsSlice,
			"recentRuns": recent,
			"attention":  a.fx.Overview["needsAttention"],
			"freshness":  a.fx.Overview["tableFreshness"],
		})
		return
	}
	if resource == "diagnostics" && len(rest) == 0 && method == http.MethodGet {
		common := asMap(a.fx.Common["common"])
		writeData(w, http.StatusOK, map[string]any{
			"node":         common["nodeName"],
			"version":      common["version"],
			"generatedAt":  a.nowIso(),
			"kernelStatus": common["kernelStatus"],
			"note":         "logs and versions only, never table data",
		})
		return
	}
	if resource == "pipelines" {
		a.handlePipelines(w, r, rest)
		return
	}
	if resource == "runs" && len(rest) == 1 && method == http.MethodGet {
		a.handleEngineRun(w, r, rest[0])
		return
	}
	if resource == "notebooks" {
		a.handleNotebooks(w, r, rest)
		return
	}
	if resource == "tables" {
		a.handleTables(w, r, rest)
		return
	}
	if resource == "sync" {
		a.handleSync(w, r, rest)
		return
	}
	if resource == "settings" {
		a.handleSettings(w, r, rest)
		return
	}
	if resource == "welcome" {
		a.handleWelcome(w, r, rest)
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func splitPath(path string) []string {
	raw := strings.Split(strings.TrimPrefix(path, "/"), "/")
	out := make([]string, 0, len(raw))
	for _, p := range raw {
		if p == "" {
			continue
		}
		out = append(out, p)
	}
	return out
}

func (a *API) handleAuth(w http.ResponseWriter, r *http.Request, rest []string) {
	action := ""
	if len(rest) > 0 {
		action = rest[0]
	}
	method := r.Method
	if action == "session" && len(rest) == 1 && method == http.MethodGet {
		user, err := a.currentUser(r)
		if err != nil {
			a.fail(w, err)
			return
		}
		var session any
		if user != nil {
			session = map[string]any{"user": user}
		}
		writeData(w, http.StatusOK, map[string]any{"session": session, "firstBoot": false})
		return
	}
	if action == "login" && len(rest) == 1 && method == http.MethodPost {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		username := asString(body["username"])
		password := asString(body["password"])
		authState := map[string]any{}
		if v, err := a.kv.get("auth", map[string]any{}); err == nil {
			authState = asMap(v)
		} else {
			a.fail(w, err)
			return
		}
		if username == "locked" || int64(asInt(authState["lockedUntil"])) > a.now().UnixMilli() {
			writeFixture(w, http.StatusLocked, a.fx.Auth["loginLockedOut"])
			return
		}
		usersRaw, err := a.kv.get("users", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		users := asSlice(usersRaw)
		var user map[string]any
		for _, item := range users {
			u := asMap(item)
			if asString(u["username"]) == username {
				user = u
				break
			}
		}
		if user == nil || password == "" {
			attempts := asInt(authState["failedAttempts"]) + 1
			if attempts >= 5 {
				authState["lockedUntil"] = a.now().Add(defaultLockout).UnixMilli()
				attempts = 0
			}
			authState["failedAttempts"] = attempts
			if err := a.kv.set("auth", authState); err != nil {
				a.fail(w, err)
				return
			}
			writeFixture(w, http.StatusUnauthorized, a.fx.Auth["loginFailure"])
			return
		}
		authState["failedAttempts"] = 0
		authState["lockedUntil"] = 0
		if err := a.kv.set("auth", authState); err != nil {
			a.fail(w, err)
			return
		}
		for _, item := range users {
			u := asMap(item)
			if asString(u["id"]) == asString(user["id"]) {
				u["lastLoginAt"] = a.nowIso()
				break
			}
		}
		if err := a.kv.set("users", users); err != nil {
			a.fail(w, err)
			return
		}
		session, err := a.createSession(r, user)
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true, "user": user, "redirect": "/overview"}, map[string]string{"Set-Cookie": cookieHeader(asString(session["id"]))})
		return
	}
	if action == "logout" && len(rest) == 1 && method == http.MethodPost {
		if cookie, err := r.Cookie(cookieName); err == nil && cookie.Value != "" {
			rawSessions, err := a.kv.get("sessions", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			filtered := []any{}
			for _, item := range asSlice(rawSessions) {
				if asString(asMap(item)["id"]) != cookie.Value {
					filtered = append(filtered, item)
				}
			}
			if err := a.kv.set("sessions", filtered); err != nil {
				a.fail(w, err)
				return
			}
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true}, map[string]string{"Set-Cookie": clearCookieHeader()})
		return
	}
	if action == "reset" && len(rest) == 1 && method == http.MethodPost {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		authStateRaw, err := a.kv.get("auth", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		authState := asMap(authStateRaw)
		resetFixture := asMap(a.fx.Auth["passwordResetByCode"])
		expected := asString(resetFixture["code"])
		if asBool(authState["resetCodeUsed"]) || asString(body["code"]) != expected {
			writeJSON(w, http.StatusBadRequest, cloneValue(resetFixture["failure"]))
			return
		}
		authState["resetCodeUsed"] = true
		if err := a.kv.set("auth", authState); err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, resetFixture["success"])
		return
	}
	if action == "first-boot" && len(rest) == 1 && method == http.MethodPost {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		username := asString(body["username"])
		password := asString(body["password"])
		confirm := asString(body["confirm"])
		if username == "" || password == "" || password != confirm {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "invalid", "message": "Passwords do not match."})
			return
		}
		usersRaw, err := a.kv.get("users", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		users := asSlice(usersRaw)
		var user map[string]any
		for _, item := range users {
			u := asMap(item)
			if asString(u["username"]) == username {
				user = u
				break
			}
		}
		if user == nil {
			user = map[string]any{
				"id":          "u-" + randomHex(8),
				"username":    username,
				"displayName": username,
				"role":        "admin",
				"status":      "active",
				"createdAt":   a.nowIso(),
				"lastLoginAt": a.nowIso(),
			}
			users = append(users, user)
			if err := a.kv.set("users", users); err != nil {
				a.fail(w, err)
				return
			}
		}
		authStateRaw, err := a.kv.get("auth", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		authState := asMap(authStateRaw)
		authState["adminCreated"] = true
		if err := a.kv.set("auth", authState); err != nil {
			a.fail(w, err)
			return
		}
		session, err := a.createSession(r, user)
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true, "user": user, "redirect": "/welcome"}, map[string]string{"Set-Cookie": cookieHeader(asString(session["id"]))})
		return
	}
	if action == "reset-code" && len(rest) == 1 && method == http.MethodGet {
		writeData(w, http.StatusOK, a.fx.Auth["passwordResetByCode"])
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func extractResetCode(auth map[string]any) string {
	return asString(asMap(auth["passwordResetByCode"])["code"])
}

func (a *API) handlePipelines(w http.ResponseWriter, r *http.Request, rest []string) {
	method := r.Method
	if len(rest) == 0 && method == http.MethodGet {
		raw, err := a.kv.get("pipelines", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		out := []any{}
		seen := map[string]bool{}
		for _, item := range asSlice(raw) {
			p := asMap(item)
			id := asString(p["id"])
			seen[id] = true
			// Overlay real engine lastRun when this pipeline has run for real.
			if lr := a.engineLastRunMap(id); lr != nil {
				p["lastRun"] = lr
			}
			out = append(out, map[string]any{
				"id": p["id"], "name": p["name"], "path": p["path"], "description": p["description"],
				"schedule": p["schedule"], "lastRun": p["lastRun"],
			})
		}
		// Engine-native pipelines not shadowed by fixture docs.
		if a.st != nil {
			if engPipelines, err := a.st.ListPipelines(); err == nil {
				for _, ep := range engPipelines {
					if seen[ep.ID] {
						continue
					}
					out = append(out, a.consolePipelineFromEngine(ep))
				}
			}
		}
		writeData(w, http.StatusOK, out)
		return
	}
	if len(rest) == 1 && rest[0] == "ask" && method == http.MethodPost {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		q := strings.ToLower(asString(body["question"]))
		answer := "I can only answer questions about this pipeline's cells, tests and lineage. Try asking why a table is stale or what a cell does."
		switch {
		case strings.Contains(q, "stale"):
			answer = "A table is stale when an upstream block commits a new snapshot after the last run. Run the pipeline to refresh it."
		case strings.Contains(q, "test") || strings.Contains(q, "fail"):
			answer = "Tests are @test annotations on SQL blocks. A failing test stops the commit and marks the cell error."
		case strings.Contains(q, "lineage") || strings.Contains(q, "ref("):
			answer = "Lineage is derived from ref() calls in the cells. Each ref points at a source or an earlier block."
		case strings.Contains(q, "snapshot"):
			answer = "Snapshots pin a table version. Pipelines and notebooks can pin snapshot=NN so numbers do not move under you."
		case strings.Contains(q, "schedule") || strings.Contains(q, "cron") || strings.Contains(q, "02:00"):
			answer = "Schedules are cron expressions. This pipeline runs nightly at 02:00 and on new file drops."
		}
		writeData(w, http.StatusOK, map[string]any{"answer": answer})
		return
	}
	if len(rest) == 1 && method == http.MethodGet {
		raw, err := a.kv.get("pipelines", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		for _, item := range asSlice(raw) {
			p := asMap(item)
			if asString(p["id"]) == rest[0] {
				if lr := a.engineLastRunMap(rest[0]); lr != nil {
					p["lastRun"] = lr
				}
				writeData(w, http.StatusOK, p)
				return
			}
		}
		// Engine-native pipeline?
		if a.st != nil {
			if ep, err := a.st.GetPipeline(rest[0]); err == nil {
				writeData(w, http.StatusOK, a.consolePipelineFromEngine(ep))
				return
			}
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if len(rest) == 2 && rest[1] == "run" && method == http.MethodPost {
		pipelineID := rest[0]
		// Fixture docs are the console's source of truth: translate fresh on
		// every run so spec fixes apply. Engine-store pipelines are the
		// fallback for /api/v1-created pipelines.
		var spec model.PipelineSpec
		var fixturePipeline map[string]any
		raw, err := a.kv.get("pipelines", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		for _, item := range asSlice(raw) {
			p := asMap(item)
			if asString(p["id"]) == pipelineID {
				fixturePipeline = p
				break
			}
		}
		if fixturePipeline != nil {
			spec, err = specFromFixturePipeline(fixturePipeline)
			if err != nil {
				var ute *untranslatableError
				if errors.As(err, &ute) {
					writeJSON(w, http.StatusUnprocessableEntity, map[string]any{
						"message": ute.reason,
						"ok":      false,
					})
					return
				}
				a.fail(w, err)
				return
			}
		} else if a.st != nil {
			if ep, err := a.st.GetPipeline(pipelineID); err == nil {
				spec = ep.PipelineSpec
			}
		}
		if spec.ID == "" {
			writeError(w, http.StatusNotFound, "Not found")
			return
		}
		runID, err := a.startConsoleRun(pipelineID, spec)
		if err != nil {
			a.fail(w, err)
			return
		}
		cells := len(spec.Tasks)
		writeData(w, http.StatusOK, map[string]any{
			"ok": true, "pipeline": pipelineID, "cells": cells, "run_id": runID,
		})
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

// handleEngineRun serves GET /api/runs/{id} for the console's run polling.
func (a *API) handleEngineRun(w http.ResponseWriter, r *http.Request, runID string) {
	if a.st == nil {
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	run, err := a.st.GetRun(runID)
	if err != nil {
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	writeData(w, http.StatusOK, engineRunJSON(run))
}

func (a *API) handleNotebooks(w http.ResponseWriter, r *http.Request, rest []string) {
	method := r.Method
	if len(rest) == 0 && method == http.MethodGet {
		raw, err := a.kv.get("notebooks", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		out := []any{}
		for _, item := range asSlice(raw) {
			n := asMap(item)
			out = append(out, map[string]any{
				"id": n["id"], "path": n["path"], "title": n["title"], "language": n["language"],
				"kernel": n["kernel"], "dirty": n["dirty"], "neverRun": n["neverRun"],
				"editedAt": n["editedAt"], "cellCount": len(asSlice(n["cells"])),
			})
		}
		writeData(w, http.StatusOK, out)
		return
	}
	if len(rest) == 1 && method == http.MethodGet {
		raw, err := a.kv.get("notebooks", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		for _, item := range asSlice(raw) {
			n := asMap(item)
			if asString(n["id"]) == rest[0] {
				writeData(w, http.StatusOK, n)
				return
			}
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if len(rest) == 2 && rest[1] == "run" && method == http.MethodPost {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		if a.eng != nil && a.st != nil {
			nb, err := a.runNotebookReal(rest[0])
			if err != nil {
				if strings.Contains(err.Error(), "not found") {
					writeError(w, http.StatusNotFound, "Not found")
					return
				}
				writeError(w, http.StatusUnprocessableEntity, err.Error())
				return
			}
			var cellID any
			if v, ok := body["cellId"]; ok {
				cellID = v
			}
			writeData(w, http.StatusOK, map[string]any{"ok": true, "notebook": nb["id"], "cellId": cellID, "notebookDoc": nb})
			return
		}
		raw, err := a.kv.get("notebooks", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		for _, item := range asSlice(raw) {
			n := asMap(item)
			if asString(n["id"]) == rest[0] {
				var cellID any
				if v, ok := body["cellId"]; ok {
					cellID = v
				}
				writeData(w, http.StatusOK, map[string]any{"ok": true, "notebook": n["id"], "cellId": cellID})
				return
			}
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func (a *API) handleTables(w http.ResponseWriter, r *http.Request, rest []string) {
	method := r.Method
	if len(rest) == 1 && rest[0] == "catalog" && method == http.MethodGet {
		raw, err := a.kv.get("catalog", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		tree := asSlice(raw)
		// Merge engine tables into the catalog tree.
		for _, name := range a.engineTableNames() {
			ns, leaf := splitEngineTable(name)
			merged := false
			for _, item := range tree {
				node := asMap(item)
				if asString(node["name"]) == ns && asString(node["kind"]) == "namespace" {
					children := asSlice(node["children"])
					dup := false
					for _, ch := range children {
						if asString(asMap(ch)["name"]) == leaf {
							dup = true
							break
						}
					}
					if !dup {
						node["children"] = append(children, map[string]any{"name": leaf, "kind": "table"})
					}
					merged = true
					break
				}
			}
			if !merged {
				tree = append(tree, map[string]any{
					"name": ns, "kind": "namespace",
					"children": []any{map[string]any{"name": leaf, "kind": "table"}},
				})
			}
		}
		writeData(w, http.StatusOK, tree)
		return
	}
	if len(rest) == 0 && method == http.MethodGet {
		raw, err := a.kv.get("tables", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		out := []any{}
		seen := map[string]bool{}
		for _, item := range asMap(raw) {
			fq := asString(asMap(item)["fqName"])
			seen[fq] = true
			out = append(out, fq)
		}
		for _, name := range a.engineTableNames() {
			ns, leaf := splitEngineTable(name)
			fq := ns + "." + leaf
			if !seen[fq] {
				seen[fq] = true
				out = append(out, fq)
			}
		}
		writeData(w, http.StatusOK, out)
		return
	}
	if len(rest) == 2 && method == http.MethodGet {
		fq := rest[0] + "." + rest[1]
		raw, err := a.kv.get("tables", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		if table, ok := asMap(raw)[fq]; ok {
			writeData(w, http.StatusOK, table)
			return
		}
		// Engine table lookup: try namespaced then flat name.
		for _, candidate := range []string{fq, rest[1]} {
			if detail, err := a.engineTableDetail(candidate); err == nil {
				writeData(w, http.StatusOK, detail)
				return
			}
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if len(rest) == 3 && rest[2] == "export" && method == http.MethodPost {
		fq := rest[0] + "." + rest[1]
		raw, err := a.kv.get("tables", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		if _, ok := asMap(raw)[fq]; ok {
			writeData(w, http.StatusOK, map[string]any{"ok": true, "destination": "exports/"})
			return
		}
		// Real CSV export for engine tables.
		for _, candidate := range []string{fq, rest[1]} {
			dest, err := a.exportEngineTableCSV(candidate, a.dataDir)
			if err == nil {
				writeData(w, http.StatusOK, map[string]any{"ok": true, "destination": dest})
				return
			}
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func (a *API) handleSync(w http.ResponseWriter, r *http.Request, rest []string) {
	method := r.Method
	if len(rest) == 0 && method == http.MethodGet {
		raw, err := a.kv.get("sync", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, raw)
		return
	}
	if len(rest) == 1 && rest[0] == "retry" && method == http.MethodPost {
		raw, err := a.kv.get("sync", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		syncMap := asMap(raw)
		syncMap["retries"] = asInt(syncMap["retries"]) + 1
		if err := a.kv.set("sync", syncMap); err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true, "status": "No link. Retrying"})
		return
	}
	if len(rest) == 1 && rest[0] == "export-usb" && method == http.MethodPost {
		raw, err := a.kv.get("sync", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true, "written": len(asSlice(asMap(raw)["queue"]))})
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func (a *API) handleSettings(w http.ResponseWriter, r *http.Request, rest []string) {
	if len(rest) == 0 {
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	section := rest[0]
	method := r.Method
	if section == "modules" {
		if len(rest) == 1 && method == http.MethodGet {
			raw, err := a.kv.get("modules", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, raw)
			return
		}
		if len(rest) == 2 && method == http.MethodPatch {
			raw, err := a.kv.get("modules", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			modules := asSlice(raw)
			var mod map[string]any
			for _, item := range modules {
				m := asMap(item)
				if asString(m["id"]) == rest[1] {
					mod = m
					break
				}
			}
			if mod == nil {
				writeError(w, http.StatusNotFound, "Not found")
				return
			}
			if asBool(mod["alwaysOn"]) {
				writeData(w, http.StatusOK, mod)
				return
			}
			body, err := readBody(r)
			if err != nil {
				writeError(w, http.StatusBadRequest, "Invalid JSON body")
				return
			}
			if enabled, ok := body["enabled"].(bool); ok {
				mod["enabled"] = enabled
			}
			if err := a.kv.set("modules", modules); err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, mod)
			return
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if section == "system" && len(rest) == 1 && method == http.MethodGet {
		writeData(w, http.StatusOK, a.fx.Settings["system"])
		return
	}
	if section == "backups" && len(rest) == 1 && method == http.MethodGet {
		writeData(w, http.StatusOK, a.fx.Settings["backups"])
		return
	}
	if section == "api-tokens" {
		if len(rest) == 1 && method == http.MethodGet {
			raw, err := a.kv.get("apiTokens", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, raw)
			return
		}
		if len(rest) == 1 && method == http.MethodPost {
			body, err := readBody(r)
			if err != nil {
				writeError(w, http.StatusBadRequest, "Invalid JSON body")
				return
			}
			name := asString(body["name"])
			if name == "" {
				name = "cli · new"
			}
			var scopes any = []string{"read"}
			if v, ok := body["scopes"]; ok {
				scopes = v
			}
			token := map[string]any{
				"id":         fmt.Sprintf("tok-%d", a.now().UnixMilli()),
				"name":       name,
				"scopes":     scopes,
				"createdAt":  a.nowIso(),
				"lastUsedAt": nil,
				"revoked":    false,
				"secret":     "otp_" + randomHex(4) + "…" + randomHex(2),
			}
			raw, err := a.kv.get("apiTokens", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			tokens := append([]any{token}, asSlice(raw)...)
			if err := a.kv.set("apiTokens", tokens); err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, token)
			return
		}
		if len(rest) == 3 && rest[2] == "revoke" && method == http.MethodPost {
			raw, err := a.kv.get("apiTokens", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			tokens := asSlice(raw)
			var token map[string]any
			for _, item := range tokens {
				t := asMap(item)
				if asString(t["id"]) == rest[1] {
					token = t
					break
				}
			}
			if token == nil {
				writeError(w, http.StatusNotFound, "Not found")
				return
			}
			token["revoked"] = true
			if err := a.kv.set("apiTokens", tokens); err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, token)
			return
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if section == "error-log" && len(rest) == 1 && method == http.MethodGet {
		raw, err := a.kv.get("errorLog", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, raw)
		return
	}
	if section == "users" {
		if len(rest) == 1 && method == http.MethodGet {
			raw, err := a.kv.get("users", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			writeData(w, http.StatusOK, raw)
			return
		}
		if len(rest) == 3 && rest[2] == "reset-code" && method == http.MethodPost {
			raw, err := a.kv.get("users", []any{})
			if err != nil {
				a.fail(w, err)
				return
			}
			var user map[string]any
			for _, item := range asSlice(raw) {
				u := asMap(item)
				if asString(u["username"]) == rest[1] || asString(u["id"]) == rest[1] {
					user = u
					break
				}
			}
			if user == nil {
				writeError(w, http.StatusNotFound, "Not found")
				return
			}
			writeData(w, http.StatusOK, map[string]any{
				"ok": true, "code": extractResetCode(a.fx.Auth), "message": "Code issued",
			})
			return
		}
		writeError(w, http.StatusNotFound, "Not found")
		return
	}
	if section == "password" && len(rest) == 1 && method == http.MethodPost {
		account := asMap(a.fx.Settings["account"])
		passwordChange := asMap(account["passwordChange"])
		writeData(w, http.StatusOK, map[string]any{"ok": true, "message": passwordChange["doneMessage"]})
		return
	}
	if section == "delete-data" && len(rest) == 1 && method == http.MethodDelete {
		body, err := readBody(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid JSON body")
			return
		}
		target := asString(body["target"])
		if target == "" {
			target = "unknown"
		}
		raw, err := a.kv.get("sync", map[string]any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		syncMap := asMap(raw)
		syncMap["queue"] = []any{}
		if err := a.kv.set("sync", syncMap); err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true, "deleted": target, "purgeLogged": true})
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}

func (a *API) handleWelcome(w http.ResponseWriter, r *http.Request, rest []string) {
	method := r.Method
	if len(rest) == 0 && method == http.MethodGet {
		steps, err := a.welcomeSteps()
		if err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"steps": steps})
		return
	}
	if len(rest) == 2 && rest[1] == "done" && method == http.MethodPost {
		raw, err := a.kv.get("welcomeDone", []any{})
		if err != nil {
			a.fail(w, err)
			return
		}
		done := map[string]bool{}
		for _, item := range asSlice(raw) {
			done[asString(item)] = true
		}
		done[rest[0]] = true
		next := make([]any, 0, len(done))
		for key := range done {
			next = append(next, key)
		}
		if err := a.kv.set("welcomeDone", next); err != nil {
			a.fail(w, err)
			return
		}
		writeData(w, http.StatusOK, map[string]any{"ok": true})
		return
	}
	writeError(w, http.StatusNotFound, "Not found")
}
