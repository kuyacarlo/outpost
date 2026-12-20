# offline-pipeline API contract

Base path: `/api/v1`. All responses are JSON. Errors are
`{"error":"message"}` with 4xx/5xx status.

## CLI

```
pipeline -addr 127.0.0.1:8090 \
  -db ./data/pipeline.db \
  -data-dir ./data \
  -worker python3 \
  -worker-script ./engine/worker.py \
  -handlers examples.handlers \
  -auth-token "$PIPELINE_AUTH_TOKEN"
```

- `-auth-token` defaults to env `PIPELINE_AUTH_TOKEN`. When non-empty, every
  `/api/v1/*` request requires `Authorization: Bearer <token>`. `/healthz` is
  always public.
- `-worker-script` defaults to `./engine/worker.py` relative to the process
  working directory; the worker is invoked with `python3` and one JSON request
  on stdin, returning one JSON result on stdout.
- `-handlers` optionally names a Python module path (relative to worker cwd)
  exposing `register(worker)`, for `handler` tasks.

## Health

`GET /healthz` -> `200 {"status":"ok"}`. No auth.

## Pipelines

Data shape:

```json
{
  "id": "sales_rollup",
  "name": "Sales rollup",
  "description": "optional",
  "tasks": [
    {
      "id": "seed",
      "type": "sql",
      "query": "CREATE TABLE IF NOT EXISTS raw_sales (...); ...",
      "depends_on": []
    },
    {
      "id": "totals",
      "type": "sql",
      "query": "SELECT region, SUM(amount) AS total FROM raw_sales GROUP BY region ORDER BY region",
      "output_table": "clean_region_totals",
      "depends_on": ["seed"]
    },
    {
      "id": "summarize",
      "type": "python",
      "code": "rows = db.execute('SELECT ...').fetchall()\nresult = {'rows': len(rows)}",
      "depends_on": ["totals"]
    }
  ]
}
```

- `id` is optional on create; when absent, derive a URL-safe id from `name`.
  Upsert semantics: `POST /api/v1/pipelines` with an existing id replaces the
  spec after validation.
- Task `type` is `sql`, `python`, or `handler`.
  - `sql`: `query` required. Optional `output_table`; when set, query results
    are materialized into that SQLite table (replace existing table atomically
    in a transaction). Task output is `{type:"table", columns, rows,
    row_count}` for SELECT-like statements, or `{type:"result", rows_affected,
    statement}` otherwise.
  - `python`: `code` required. The worker runs it with `db`
    (`sqlite3.Connection` to the pipeline database, autocommit), `inputs`
    (upstream task outputs keyed by task id), `payload` (run payload),
    `data_dir`, and `query(sql)` helper. If the code assigns `result`, that
    JSON-serializable value is the output; otherwise output is
    `{type:"result", stdout:"..."}`. Exceptions fail the task.
  - `handler`: `handler` required. Calls a Python handler registered by
    `-handlers`, receiving `{payload, inputs}` and returning JSON.
- Validation: id non-empty/slug-safe, at least one task, unique task ids,
  dependencies exist, acyclic. Invalid specs return 400.

Endpoints:

- `POST /api/v1/pipelines` -> 201 created (or 200 replaced) with pipeline spec
  plus `created_at`/`updated_at`.
- `GET /api/v1/pipelines` -> `{"pipelines":[...]}` newest/created order.
- `GET /api/v1/pipelines/{id}` -> pipeline spec, 404 if missing.
- `DELETE /api/v1/pipelines/{id}` -> `{"deleted": true}` or 404.

## Runs

Run state machine: `queued -> running -> passed | failed | cancelled`.

- `POST /api/v1/pipelines/{id}/runs` with optional `{"payload": {...}}` -> 202
  `{"run_id":"run-...","pipeline_id":"...","status":"queued"}`. Execution is
  asynchronous. Unknown pipeline -> 404; invalid body -> 400.
- `GET /api/v1/runs?limit=20` -> `{"runs":[...]}` newest first.
- `GET /api/v1/runs/{id}` -> run:
  ```json
  {
    "id": "run-1",
    "pipeline_id": "sales_rollup",
    "status": "passed",
    "trigger": "manual",
    "payload": {},
    "error": "",
    "created_at": "2026-12-18T...Z",
    "started_at": "...",
    "finished_at": "...",
    "duration_ms": 42,
    "tasks": [
      {"id":"seed","type":"sql","status":"passed","output":{...},"error":"","duration_ms":3}
    ]
  }
  ```
- `POST /api/v1/runs/{id}/cancel` -> marks queued/running run cancelled; a
  non-cancellable run returns 409; missing 404.

Task statuses: `pending`, `running`, `passed`, `failed`, `skipped`. When a task
fails, downstream tasks become `skipped`, the run becomes `failed`, and the
error is recorded. On process start, any `queued` or `running` runs are reset
to `queued` with unfinished tasks reset to `pending` and re-executed
(at-least-once recovery).

## Runtime tasks (mage-compatible)

- `POST /api/v1/tasks/dispatch` body `{"pipeline_id","task_name","payload"}` ->
  202 `{"status":"queued","task_id":"task-...","pipeline":...,"task":...}`.
  Runs a registered Python handler task asynchronously.
- `GET /api/v1/tasks/{id}` -> task record with `status`, `output`, `error`.
- `DELETE /api/v1/tasks/{id}` -> 200 terminated, 404 missing, 409 terminal.

## Tables

- `GET /api/v1/tables` -> `{"tables":[{"name":"clean_region_totals","rows":3}]}`.
  Internal tables (`pipeline_*`, `sqlite_*`) are excluded.
- `GET /api/v1/tables/{name}` -> `{"name":..., "columns":[{"name","type"}],
  "rows":[[...]], "row_count": n}` with at most 100 rows preview; 404 if
  missing. Table names may contain dots and should be URL-encoded.
