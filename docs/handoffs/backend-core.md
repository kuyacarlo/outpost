# Lane: Backend Core — Execution, Storage, Isolation (Phase 3a)

**Mission:** make the console talk to a real backend that survives tens of GB
on weak hardware. Storage layout decisions happen here — read the scale doc
first, twice.

## Read first

- `AGENTS.md`
- `MVP-HANDOFF.md` §2 (all T0 rows — this lane discharges most of them)
- `docs/mvp/data-scale.md` — **mandatory, all of it**
- `docs/mvp/phase-3-backend.md`, `docs/mvp/backend-decision.md` (Phase 0 output)
- `docs/API.md` (untracked draft — review, don't trust)
- `granary/`, `mage-databricks/`, `backend/` READMEs and internals as needed

## In scope

- `GET /api/healthz` + `POST /api/pipelines/{id}/run` wired to the real executor
- Notebook execution: cells → kernel → streamed outputs. **Status:** wired —
  `POST /api/notebooks/{id}/run` executes cells top-to-bottom through the engine
  synchronously and persists outputs/counts/states. SQL cells work end-to-end;
  python cells run against the worker's `db`/`query`/`inputs`/`result` namespace.
  Still missing: the `outpost.*` notebook API (`outpost.table`, `outpost.save`,
  `outpost.stats`, `outpost.experiment`, `export_parquet`) and polars — cells
  using them fail honestly today. Decide the dataframe story (vendor polars vs
  stdlib shim) before building it.
- Per-user kernel isolation (T0-SEC-KERNEL) **if owner keeps it in scope** —
  container, no network, memory cap, no cross-user access. Podman per AGENTS.md.
  If deferred for shared-trust, record the decision + risk explicitly.
- Sandboxed iframe for HTML/JS cell outputs (T0-SEC-OUTPUT)
- Notebooks/pipelines as plain `.py`/`.sql` files; outputs stored separately (T1-NB-FILES)
- Run order top-to-bottom in fresh kernel; flag out-of-order notebooks (T1-NB-ORDER)
- **Deletion semantics — decide first:** crypto-shred (per-dataset keys) vs
  refcounted GC + purge job. PII purge vs CAS dedup conflict; retrofit = rewrite.
- never-sync tag enforced in bundles/hub writes (T0-LEGAL-NEVERSYNC)
- Power-loss consistency: write-temp → fsync → atomic rename → catalog commit;
  real hard power-off test, not `kill -9` (T0-SH-POWERLOSS, SCALE-7)
- Scale mechanics: bulk data in files/CAS not DB rows; chunked CAS friendly to
  HDDs; out-of-core engines (DuckDB/Polars streaming) as defaults; outputs
  stream to disk, never through API memory
- Sanity checks on task outputs (from Mage batch validation): `tests` on
  TaskSpec, `@test` annotations parsed from cell comments; failing check fails
  the task, skips downstream. Supported: `not_null(col)`, `unique(col)`,
  `row_count <op> N`, `col <op> literal`

## Out of scope

- Sync bundle format and update bundles (lane: `transport-sync`)
- TLS termination (lane: `transport-sync`)
- Auth implementation (lane: `auth-identity` — consume its API)

## Constraints

- SQLite stores = metadata/queue only. Bulk data never in SQLite rows.
- Versioning must be copy-on-write/content-addressed; unchanged re-runs add ~0 bytes.
- Kernel memory caps assume data > RAM: engines must spill to disk.
- pnpm for JS tooling, Go for backends, Podman for containers.

## Done when

- Console pipeline run and notebook execution hit the real backend end-to-end
- T0-SEC-OUTPUT, T0-LEGAL-DELETE, T0-LEGAL-NEVERSYNC, T0-SH-POWERLOSS probes pass
- SCALE-3 (pipeline over tens of GB on target hardware) completes without OOM
- SCALE-7 power-off consistency verified

## Report back

Backend chosen/confirmed, storage layout, deletion-semantics decision, kernel
isolation approach, probe results, SCALE numbers, deferred items.
