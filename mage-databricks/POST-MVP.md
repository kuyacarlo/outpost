# mage-databricks — Post-MVP Roadmap

## Current state

Go gateway (`pkg/gateway`) accepts task dispatches over HTTP and queues them in
an in-memory queue; `pkg/dag` provides a topological executor; `pkg/runner`
wraps Podman for container isolation; `pkg/worker` is a Python task handler
engine. The gateway ships with an `echoExecutor` stub — real task execution is
not wired end-to-end.

## Already MVP-complete

- HTTP API: `GET /healthz`, `POST /api/v1/tasks/dispatch`,
  `GET /api/v1/tasks/{id}` with status transitions.
- In-memory task queue with `Push`/`Pop`/`Len` interface (swap-ready for Redis).
- DAG pipeline definition, topological sort, and parallel executor with
  dependency injection (`pkg/dag`).
- Podman container runner (`pkg/runner/podman.go`) for task isolation.
- Python worker with handler registry, payload validation, batch stdin/stdout
  mode, and stats counters (`pkg/worker/worker.py`).
- Sample `examples/python_pipeline` showing containerized task layout.

## Post-MVP roadmap

### P0 — finish this

- **Wire the echo executor to a real executor** — `main.go` explicitly comments
  "Replace with a real executor". The gateway must dispatch to either the Python
  worker (subprocess/socket) or the Podman runner, not echo payloads back.
- **Replace `MemoryTaskQueue` with durable queue** — in-memory queue loses tasks
  on restart. Implement Redis or SQLite-backed `TaskQueue` matching the existing
  interface; the architecture doc already names Redis as the target.
- **Connect DAG executor to gateway** — `pkg/dag` exists but nothing calls it
  from `pkg/gateway`. A `pipeline_id` dispatch should resolve to a DAG and run
  tasks with dependency ordering, not a single task name.
- **Auth on dispatch API** — `POST /api/v1/tasks/dispatch` has no auth check;
  any client can submit arbitrary code to the Python worker. Add at minimum a
  bearer token or mTLS before this touches real data.

### P1 — next

- **Python worker ↔ Go gateway protocol** — define the IPC contract (JSON over
  Unix socket or stdin/stdout batch) and implement the client side in Go.
- **Task result persistence** — `GET /api/v1/tasks/{id}` returns in-memory
  state; store results in Postgres/SQLite for audit and retry.
- **Retry/backoff policy** — failed tasks currently have no retry; add
  configurable attempts and exponential backoff in the executor.
- **Observability** — structured logging (slog), Prometheus metrics for queue
  depth/task duration/failure rate, OpenTelemetry traces across Go→Python.
- **Worker health checks** — gateway needs to detect dead workers and requeue
  or fail tasks; currently no liveness probe on the Python side.

### P2 — later

- **Multi-tenant isolation** — separate task namespaces per project with
  resource quotas (CPU/memory limits in Podman runner).
- **Pipeline versioning** — DAG definitions should be versioned so in-flight
  tasks complete on the old version while new dispatches use the new one.
- **Web UI / DAG visualizer** — Mage-AI has a notebook-like UI; a minimal
  pipeline graph viewer would help debugging.
- **Kubernetes executor** — Podman works for single-node; add a K8s Job
  executor for cluster deployments.
- **Data connector library** — `pkg/worker` handlers are user-defined; provide
  reusable handlers for Postgres, S3/MinIO, Kafka as the architecture doc
  envisions.

## Non-goals

- **Not a general workflow engine** — no cron scheduling, no event triggers,
  no human-in-the-loop approval steps. Batch pipeline dispatch only.
- **Not a data catalog** — no schema registry, no data lineage tracking, no
  dataset versioning beyond task payloads.
- **No streaming/real-time processing** — batch task execution; no Kafka
  Streams-style continuous processing in the Go layer.
- **No managed service** — self-hosted binary; no SaaS control plane, no
  multi-region orchestration.
