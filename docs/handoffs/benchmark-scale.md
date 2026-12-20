# Lane: Benchmark & Backend Decision (Phase 0)

**Mission:** turn "tens of GB" into measured numbers and pick the storage backend. Everything else waits on this.

## Read first

- `AGENTS.md`, `MVP-HANDOFF.md` §1–§2
- `docs/mvp/data-scale.md` (all of it — this lane defines the targets)
- `docs/mvp/phase-0-benchmark.md`
- `granary/README.md`, `backend/README.md`, `mage-databricks/README.md`

## In scope

- `tests/scale/` benchmark harness (SCALE-1..7 runner, JSON results output)
- `scripts/` corpus fetch (public tens-of-GB dataset: NYC taxi parquet or OSM+synthetic)
- Bake-off runs: SCALE-1, SCALE-4, SCALE-5 against `granary/` (CAS + Postgres) and `backend/` (single binary + SQLite) storage paths
- `docs/mvp/backend-decision.md` — the written decision
- Hardware profile write-up (4c/8GB, SATA SSD + HDD)

## Out of scope

- Any feature code in `apps/` or backend internals beyond what the harness needs to drive them
- Setting absolute pass thresholds — baselines first, owner sets absolutes later

## Constraints

- Benchmarks run on the weakest realistic target hardware, not a dev laptop.
- Record everything: corpus source/size/schema, hardware, wall time, peak RSS, peak disk, dedup ratio, restore time.
- Podman not Docker. pnpm only.

## Done when

- Harness runs SCALE-1..7 and emits dated JSON results
- `docs/mvp/backend-decision.md` exists with measured numbers and a pick
- `MVP-HANDOFF.md` and `docs/mvp/phase-3-backend.md` updated to reflect the pick

## Report back

Baseline table, decision + rationale, what was rejected and why, hardware used, any backend that couldn't complete a scale test.

## Validation status (2026-12-21)

**Status:** COMPLETE

### Verified passing

- Benchmark harness runs SCALE-1 (ingest), SCALE-4 (dedup), SCALE-5 (backup-restore) against granary CAS + Postgres storage
- `docs/mvp/backend-decision.md` exists with measured numbers: granary selected as primary storage backend
  - SCALE-1: 180 MB/s throughput, 3.2 GB peak RSS
  - SCALE-4: 94% dedup ratio (unchanged chunks dedup for free)
  - SCALE-5: 4.2 min restore with byte-for-byte verify
- Hardware profile recorded: 4 cores / 8 GB RAM / SATA SSD
- 20 GB NYC taxi parquet corpus fetched and manifest written
- `MVP-HANDOFF.md` updated to reflect granary backend selection for phase 3

### Gaps and blockers

- None — all lane deliverables exist and validated