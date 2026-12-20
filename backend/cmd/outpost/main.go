// Command outpost serves the local console API, pipeline engine and built UI.
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"outpost/backend/internal/consoleapi"
	"outpost/backend/internal/engine"
	"outpost/backend/internal/server"
	"outpost/backend/internal/store"
	"outpost/backend/internal/web"
	"outpost/backend/internal/worker"
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func findRepoRoot() string {
	var starts []string
	if cwd, err := os.Getwd(); err == nil {
		starts = append(starts, cwd)
	}
	if exe, err := os.Executable(); err == nil {
		starts = append(starts, filepath.Dir(exe))
	}
	for _, start := range starts {
		dir := start
		for {
			if _, err := os.Stat(filepath.Join(dir, "pnpm-workspace.yaml")); err == nil {
				if _, err := os.Stat(filepath.Join(dir, "backend", "go.mod")); err == nil {
					return dir
				}
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	return ""
}

func resolveDefault(root string, elem ...string) string {
	if root != "" {
		p := filepath.Join(append([]string{root}, elem...)...)
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return filepath.Join(elem[len(elem)-1:]...)
}

func defaultWorkerScript(root string) string {
	if root != "" {
		p := filepath.Join(root, "backend", "engine", "worker.py")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	for _, p := range []string{"backend/engine/worker.py", "engine/worker.py"} {
		if _, err := os.Stat(p); err == nil {
			abs, _ := filepath.Abs(p)
			return abs
		}
	}
	return "./engine/worker.py"
}

func main() {
	root := findRepoRoot()
	addrFlag := flag.String("addr", "", "listen address (default 127.0.0.1:8090)")
	hostFlag := flag.String("host", "127.0.0.1", "listen host")
	portFlag := flag.Int("port", 8090, "listen port")
	dbPath := flag.String("db", resolveDefault(root, "data", "outpost.db"), "SQLite database path")
	dataDir := flag.String("data-dir", resolveDefault(root, "data"), "working directory for task code")
	python := flag.String("worker", "python3", "Python interpreter")
	workerScript := flag.String("worker-script", defaultWorkerScript(root), "Python worker script path")
	handlers := flag.String("handlers", "", "optional Python handlers module")
	authToken := flag.String("auth-token", envOr("OUTPOST_AUTH_TOKEN", envOr("PIPELINE_AUTH_TOKEN", "")), "engine bearer token (default env OUTPOST_AUTH_TOKEN or PIPELINE_AUTH_TOKEN)")
	siteDist := flag.String("site-dist", resolveDefault(root, "apps", "site", "dist"), "built site directory")
	consoleDist := flag.String("console-dist", resolveDefault(root, "apps", "console", "dist"), "built console directory")
	flag.Parse()

	addr := *addrFlag
	if addr == "" {
		addr = net.JoinHostPort(*hostFlag, itoa(*portFlag))
	}

	absDB, err := filepath.Abs(*dbPath)
	if err != nil {
		log.Fatalf("resolve db path: %v", err)
	}
	absData, err := filepath.Abs(*dataDir)
	if err != nil {
		log.Fatalf("resolve data dir: %v", err)
	}
	if err := os.MkdirAll(absData, 0o755); err != nil {
		log.Fatalf("create data dir: %v", err)
	}
	absWorker := *workerScript
	if !filepath.IsAbs(absWorker) {
		if p, err := filepath.Abs(absWorker); err == nil {
			absWorker = p
		}
	}

	st, err := store.Open(absDB)
	if err != nil {
		log.Fatalf("open store: %v", err)
	}
	defer st.Close()

	eng := engine.New(st, worker.Config{
		Python:   *python,
		Script:   absWorker,
		Handlers: *handlers,
		DataDir:  absData,
		DBPath:   absDB,
	})
	if recovered, err := eng.Recover(); err != nil {
		log.Fatalf("recover runs: %v", err)
	} else if len(recovered) > 0 {
		log.Printf("recovered %d unfinished run(s)", len(recovered))
	}

	consoleAPI, err := consoleapi.New(st, eng, absData)
	if err != nil {
		log.Fatalf("init console api: %v", err)
	}
	engineAPI := server.New(st, eng, *authToken)
	static := web.New(*siteDist, *consoleDist)

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		if path == "/healthz" || path == "/api/v1" || strings.HasPrefix(path, "/api/v1/") {
			engineAPI.ServeHTTP(w, r)
			return
		}
		if path == "/api" || strings.HasPrefix(path, "/api/") {
			consoleAPI.ServeHTTP(w, r)
			return
		}
		static.ServeHTTP(w, r)
	})

	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("listen %s: %v", addr, err)
	}
	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		log.Printf("outpost listening on http://%s", ln.Addr().String())
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("serve: %v", err)
		}
	}()

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, syscall.SIGINT, syscall.SIGTERM)
	<-signals
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var buf [20]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}
