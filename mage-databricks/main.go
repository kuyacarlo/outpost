package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/kuyacarlo/mage-databricks/pkg/gateway"
	"github.com/kuyacarlo/mage-databricks/pkg/pipeline"
	"github.com/kuyacarlo/mage-databricks/pkg/workerexec"
)

// bearerAuth returns an AuthHook requiring `Authorization: Bearer <token>`.
// When token is empty the hook allows all requests (dev mode).
func bearerAuth(token string) gateway.AuthHook {
	if token == "" {
		return nil
	}
	return func(r *http.Request, p gateway.TaskDispatchPayload) error {
		if r.Header.Get("Authorization") != "Bearer "+token {
			return fmt.Errorf("missing or invalid bearer token")
		}
		return nil
	}
}

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	queueDB := flag.String("queue-db", "", "SQLite path for durable task queue (empty = in-memory)")
	authToken := flag.String("auth-token", os.Getenv("MAGE_AUTH_TOKEN"), "Bearer token required on dispatch (or MAGE_AUTH_TOKEN env)")
	pythonBin := flag.String("python", "python3", "Python interpreter for the task worker")
	handlers := flag.String("handlers", "", "Python handlers module (sets MAGE_WORKER_HANDLERS)")
	workerTimeout := flag.Duration("worker-timeout", 5*time.Minute, "per-task worker timeout")
	noWorker := flag.Bool("no-worker", false, "disable the Python worker executor (DAG-only gateway)")
	pipelineSpecs := flag.String("pipeline-spec", "", "comma-separated JSON pipeline spec files to register as DAGs")
	flag.Parse()

	var queue gateway.TaskQueue
	var sqliteQ *gateway.SQLiteTaskQueue
	if *queueDB != "" {
		var err error
		sqliteQ, err = gateway.NewSQLiteTaskQueue(*queueDB)
		if err != nil {
			log.Fatalf("sqlite queue: %v", err)
		}
		defer sqliteQ.Close()
		queue = sqliteQ
		log.Printf("using durable sqlite queue at %s", *queueDB)
	} else {
		queue = gateway.NewMemoryTaskQueue()
		log.Print("using in-memory task queue (set -queue-db for durability)")
	}

	// Executor chain: registered DAG pipelines first, then the Python
	// worker for everything else. Wrapped in retry + timeout.
	pipes := pipeline.NewRegistry()
	var workerExec gateway.TaskExecutor
	if !*noWorker {
		workDir := workerexec.RepoRoot("")
		if workDir == "" {
			workDir, _ = os.Getwd()
		}
		workerExec = workerexec.New(workerexec.Config{
			PythonBin:      *pythonBin,
			WorkDir:        workDir,
			HandlersModule: *handlers,
			Timeout:        *workerTimeout,
		})
		log.Printf("python worker executor enabled (python=%s, handlers=%s)", *pythonBin, *handlers)
	}

	// Load DAG pipeline specs. Nodes execute through the worker executor so
	// spec tasks map to Python handlers by name.
	if *pipelineSpecs != "" {
		if workerExec == nil {
			log.Fatal("-pipeline-spec requires the worker executor (remove -no-worker)")
		}
		workerFn := pipeline.GatewayWorker(workerExec)
		for _, path := range strings.Split(*pipelineSpecs, ",") {
			path = strings.TrimSpace(path)
			if path == "" {
				continue
			}
			spec, err := pipeline.LoadSpec(path)
			if err != nil {
				log.Fatalf("load pipeline spec: %v", err)
			}
			p, err := pipeline.BuildFromSpec(spec, workerFn)
			if err != nil {
				log.Fatalf("build pipeline %q: %v", spec.Name, err)
			}
			pipes.Register(spec.Name, p)
			log.Printf("registered DAG pipeline %q (%d tasks)", spec.Name, len(spec.Tasks))
		}
	}

	var exec gateway.TaskExecutor
	if workerExec != nil {
		exec = &pipeline.Executor{Registry: pipes, Fallback: workerExec}
	} else {
		exec = &pipeline.Executor{Registry: pipes}
	}
	exec = &gateway.TimeoutExecutor{Inner: exec, Timeout: *workerTimeout + time.Minute}
	exec = &gateway.RetryExecutor{Inner: exec, Attempts: 2}

	registry := gateway.NewTaskRegistry(exec)
	handler := gateway.NewGatewayHandler(queue, registry)
	handler.SetAuth(bearerAuth(*authToken))
	if *authToken != "" {
		log.Print("dispatch auth: bearer token required")
	} else {
		log.Print("WARNING: dispatch auth disabled (no -auth-token / MAGE_AUTH_TOKEN)")
	}

	mux := http.NewServeMux()
	mux.Handle("/", handler)

	srv := &http.Server{
		Addr:              *addr,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("mage-databricks gateway listening on %s", *addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	// Graceful shutdown on SIGINT/SIGTERM.
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "shutdown error: %v\n", err)
		os.Exit(1)
	}
	log.Println("mage-databricks gateway stopped")
}
