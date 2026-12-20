# offline-pipeline

A self-contained local pipeline engine inspired by `mage-databricks`, built to
run with no cloud account, no Postgres, no Redis, and no container runtime.
One Go binary serves the HTTP API, stores state and table data in SQLite, and
runs SQL, Python, and handler tasks through a Python 3 standard-library worker.

## What it does

- Defines pipelines as a JSON DAG (`tasks` with `depends_on`).
- Executes `sql`, `python`, and registered `handler` tasks in dependency order.
- Persists pipelines, runs, task outputs, and user tables in one SQLite file.
- Recovers unfinished runs after a restart.
- Exposes a loopback HTTP API with optional bearer-token auth.

## Quick start

```sh
go build -o bin/pipeline ./cmd/pipeline
./bin/pipeline -addr 127.0.0.1:8090 -db ./data/pipeline.db -data-dir ./data -worker-script ./engine/worker.py
```

Run the acceptance evals (builds, unit/integration suites, black-box API,
pipeline execution, failure propagation, restart recovery, auth):

```sh
bash scripts/evals.sh
```

## Layout

- `cmd/pipeline` — CLI entry point and graceful shutdown.
- `internal/dag` — DAG validation and topological execution.
- `internal/store` — SQLite persistence for pipelines, runs, and tasks.
- `internal/server` — HTTP API, auth, SSE-free polling responses.
- `internal/worker` — Go to Python worker bridge and built-in task execution.
- `engine/worker.py` — Python stdlib worker for `sql`, `python`, and `handler` tasks.
- `docs/API.md` — HTTP API and task contracts.
- `docs/KPIS.md` — MVP success metrics and eval mapping.

## Scope

MVP covers local batch pipelines. Scheduling, multi-user auth, distributed
runners, and binary blob datasets are out of scope. See `docs/KPIS.md`.
