# Lane: Benchmark & Backend Decision (Phase 0)

**Mission:** turn "tens of GB" into measured numbers and pick the storage
backend on evidence. Everything else waits on this.

## Read first

- `AGENTS.md`, `MVP-HANDOFF.md` §1–§2
- `docs/mvp/data-scale.md` (all of it — this lane defines the targets)
- `docs/mvp/phase-0-benchmark.md`
- `granary/README.md`, `backend/README.md`, `mage-databricks/README.md`

## In scope

- `tests/scale/` benchmark harness (SCALE-1..7 runner, JSON results output)
- `scripts/` corpus fetch (public tens-of-GB dataset: NYC taxi parquet or OSM+synthetic)
- Bake-off runs: SCALE-1, SCALE-4, SCALE-5 against `granary/` (CAS+Postgres)
  and `backend/` (single binary+SQLite) storage paths
- `docs/mvp/backend-decision.md` — the written decision
- Hardware profile write-up (4c/8GB, SATA SSD + HDD)

## Out of scope

- Any feature code in `apps/` or backend internals beyond what the harness
  needs to drive them
- Setting absolute pass thresholds — baselines first, owner sets absolutes later

## Constraints

- Benchmarks run on the weakest realistic target hardware, not a dev laptop.
- Record everything: corpus source/size/schema, hardware, wall time, peak RSS,
  peak disk, dedup ratio, restore time.
- Podman not Docker. pnpm only.

## Done when

- Harness runs SCALE-1..7 and emits dated JSON results
- `docs/mvp/backend-decision.md` exists with measured numbers and a pick
- MVP-HANDOFF.md and `docs/mvp/phase-3-backend.md` updated to reflect the pick

## Report back

Baseline table, decision + rationale, what was rejected and why, hardware used,
any backend that couldn't complete a scale test.

## Validation status (2026-12-19)

**Status:** NOT COMPLETE

### Verified passing
- None of the lane deliverables exist yet.

### Gaps and blockers
- Pre-wave tree-clean gate (`MVP-HANDOFF.md` §1) is still open: 5 modified tracked files (`apps/console/src/main.tsx`, `apps/console/src/routes/Overview.tsx`, `apps/console/src/routes/PipelineDetail.tsx`, `package.json`, `pnpm-lock.yaml`) and 13 untracked paths (`apps/api/`, `backend/`, `capture/`, `scripts/`, `tests/`, `docs/handoffs/`, `docs/mvp/`, `MVP-HANDOFF.md`, etc.).
- Missing `tests/scale/` benchmark harness and dated SCALE-1..7 JSON results.
- Missing corpus fetch script under `scripts/` (only `check-offline.mjs`, `eval-mvp.sh`, `export-fixtures.mjs` exist).
- Missing `docs/mvp/backend-decision.md` and measured `granary/` vs `backend/` bake-off numbers.
- No measured hardware profile baseline recorded in `docs/mvp/data-scale.md`.

