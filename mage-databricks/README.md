# mage-databricks

Mage-AI inspired multi-project data platform: a Go control-plane gateway that
dispatches pipeline tasks to a Python worker engine, with optional Podman
container isolation for heavy tasks.

See `docs/architecture.md` for the Authentik-style split-engine design.

## Layout

- `main.go` — Go gateway entrypoint (HTTP API + task registry)
- `pkg/gateway` — HTTP gateway, task queue (in-memory or SQLite), task registry, dispatch/status API
- `pkg/dag` — pipeline DAG definition, topological sort, executor
- `pkg/pipeline` — DAG registry + JSON pipeline specs bridged to the gateway
- `pkg/workerexec` — Go→Python worker bridge (spawns `python3 -m pkg.worker.worker` per task)
- `pkg/runner` — Podman container task runner
- `pkg/worker` — Python task worker (handler registry, batch mode)
- `examples/python_pipeline` — sample containerized Python task

## Gateway API

- `GET /healthz` — liveness probe
- `POST /api/v1/tasks/dispatch` — body `{"pipeline_id", "task_name", "payload"}`;
  returns `202` with a `task_id`
- `GET /api/v1/tasks/{id}` — task status (`queued`/`running`/`completed`/`failed`)
  with `output` or `error`
- `DELETE /api/v1/tasks/{id}` — terminate a queued/running task
- `POST /api/v1/tasks/dispatch` requires `Authorization: Bearer <token>` when
  `-auth-token`/`MAGE_AUTH_TOKEN` is set

## Run

```bash
go build -o mage-databricks .

# Durable queue + auth + Python worker + a DAG pipeline spec
./mage-databricks -addr :8080 \
  -queue-db ./mage-queue.db \
  -auth-token "$MAGE_AUTH_TOKEN" \
  -handlers examples.python_pipeline.handlers \
  -pipeline-spec pipeline.json
```

`pipeline.json` describes a DAG whose nodes map to Python worker handlers:

```json
{"name":"etl","tasks":[
  {"id":"extract","handler":"fetch_chapters"},
  {"id":"load","handler":"write_output","depends_on":["extract"]}
]}
```

Dispatch `{"pipeline_id":"etl","task_name":"load","payload":{...}}` — the
gateway runs the whole DAG in dependency order and returns per-task outputs.
Dispatches naming an unregistered `pipeline_id` fall through to the Python
worker directly.

## Python worker

The worker executes JSON task payloads through registered handlers:

```python
from pkg.worker.worker import PythonTaskWorker

worker = PythonTaskWorker()
worker.register_task("fetch_chapters", lambda p: {"count": 12})
result_json = worker.execute_payload(payload_json)
```

Batch mode (stdin → stdout, one JSON result per line):

```bash
MAGE_WORKER_HANDLERS=my_handlers python3 -m pkg.worker.worker < tasks.jsonl
```

where `my_handlers` exposes `register(worker)`.

## Tests

```bash
go test ./...
python3 -m pytest
```
