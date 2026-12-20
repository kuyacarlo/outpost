# offline-pipeline — MVP KPIs and Evals

Created 2026-12-18 before implementation. `scripts/evals.sh` is the executable
contract. A KPI is met only when its eval check passes on a clean run.

| KPI | Metric | Threshold | Eval |
|---|---|---|---|
| K1 offline boot | Server starts from a built binary with only a SQLite path and Python stdlib available; health returns 200 on loopback | boots < 5 s, no external services | `evals.sh` boot check |
| K2 DAG execution | SQL -> Python -> SQL pipeline executes in order; downstream table matches expected rows | 100% expected rows | `evals.sh` chain check |
| K2b graph safety | Cyclic spec rejected with 400; unknown dependency rejected; failing task skips downstream and run is `failed` | all 3 cases | `evals.sh` graph checks |
| K3 durability | Completed runs, outputs and tables survive SIGTERM + restart; a run interrupted mid-flight is recovered and reaches `passed` | both checks | `evals.sh` restart checks |
| K4 auth | With `PIPELINE_AUTH_TOKEN` set, `/api/v1/*` rejects missing/wrong bearer with 401 and accepts the token; `/healthz` stays open | 401/200/200 | `evals.sh` auth checks |
| K5 API contract | Create/list/get pipeline, create/list/get run, list/preview tables, unknown resource 404, invalid JSON 400 | all checks | `evals.sh` API checks |
| K6 tests | Go test functions and pytest tests cover DAG, store, API, worker, and end-to-end process execution | >= 40 Go tests, >= 20 Python tests | `evals.sh` counts + suites |
| K7 offline runtime | Runtime uses only loopback HTTP, SQLite, and Python stdlib; no Postgres/Redis/Podman/network client required | 0 external runtime deps | `evals.sh` dependency scan + startup with empty env |

## Non-goals for MVP

- Cron scheduling, distributed runners, container isolation, multi-tenant
  users, S3/Parquet connectors, and a web UI.
- Exactly-once execution. Recovery is at-least-once; task authors should keep
  side effects idempotent.

## Verification commands

```sh
go test ./... -count=1
python3 -m pytest -q
bash scripts/evals.sh
```
