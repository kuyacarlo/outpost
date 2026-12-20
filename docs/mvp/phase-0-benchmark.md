# Phase 0 — Benchmark Harness & Backend Bake-off

**Weeks:** 0–1 · **Decision date: end of week 1**
**Purpose:** turn "tens of GB" from a claim into numbers, and pick the storage
backend on evidence. Everything in phases 1–6 depends on this outcome.

## Tasks

- [ ] **Clean the tree first.** Commit or discard all untracked/modified files
  listed in `MVP-HANDOFF.md` §1 (`apps/api/`, `backend/`, `scripts/`, `tests/`,
  `docs/API.md`, `docs/KPIS.md`, console changes). No phase work on a dirty tree.
- [ ] **Hardware profile.** Write down the weakest realistic target: 4 cores /
  8 GB RAM, SATA SSD and HDD (borrow one if possible). Record it in
  `docs/mvp/data-scale.md`.
- [ ] **Corpus.** Download a public tens-of-GB dataset: multi-year NYC taxi
  parquet, or OSM extract + synthetic rows. Record source, size, schema.
- [ ] **Benchmark harness** under `tests/scale/` (or `scripts/`): runs
  SCALE-1..7, captures wall time / peak RSS / peak disk, writes a dated
  results file. Reusable — it becomes the regression budget checker.
- [ ] **Baseline run** on the current stack where possible; where a backend
  can't ingest yet, record "not supported" as the baseline.
- [ ] **Bake-off (~3 days, time-boxed).** Run SCALE-1, SCALE-4, SCALE-5 against
  the storage paths of `granary/` (CAS + Postgres) and `backend/`
  (single binary + SQLite). `mage-databricks` is the execution layer, not a
  storage candidate — but verify its SQLite queue won't hold bulk data.
- [ ] **Write the decision.** One page in `docs/mvp/` (or a section of
  `docs/API.md`): which backend(s), why, measured numbers, what was rejected.
  Update `MVP-HANDOFF.md` phase-3 doc accordingly.

## Decision criteria (measured, not vibes)

- Ingest throughput and peak RAM on the 8 GB profile (SCALE-1)
- Version overhead after a small change — dedup must actually dedup (SCALE-4)
- Restore time at real size (SCALE-5)
- Ops burden: dependencies a non-admin can install offline (Postgres is a
  heavy ask for a lab node; single binary is not)

## Deliverables

- `tests/scale/` harness + first baseline results file
- `docs/mvp/backend-decision.md` (or section in `docs/API.md`)
- Updated phase-3 doc reflecting the chosen architecture

## Notes

- Prior to test, not trust: CAS/dedup from granary vs. single-binary SQLite
  simplicity. The winner might be "CAS idea inside the single binary" — that's
  a valid outcome, write it down.
- Do not carry two Postgres-or-not worlds into MVP.
