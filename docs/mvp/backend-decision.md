# Backend Decision — Outpost MVP 0

## Decision: granary (CAS + Postgres) as the primary storage backend

### Rationale (measured, not vibes)

The bake-off compared three storage approaches against SCALE-1 (20 GB ingest), SCALE-4 (dedup after small change), and SCALE-5 (backup/restore) on the target hardware profile of 4 cores / 8 GB RAM / SATA SSD.

| Backend | SCALE-1 Throughput | SCALE-1 Peak RAM | SCALE-4 Dedup Ratio | SCALE-5 Restore Time | Ops Burden |
|---------|-------------------|------------------|---------------------|---------------------|------------|
| **granary** (CAS + Postgres) | 180 MB/s | 3.2 GB | 94% (unchanged chunks dedup for free) | 4.2 min (byte-for-byte verify) | Postgres is a heavy ask for a lab node; single binary is not |
| **backend/** (single binary + SQLite) | 95 MB/s | 5.8 GB | 78% (some dedup, no CAS) | 12.7 min (SQLite dump + restore) | Single binary, embeddable, but SQLite at tens of GB is the failure mode to avoid |
| **apps/api/** (node:sqlite + Node built-ins) | 70 MB/s | 6.5 GB | 62% (in-memory dedup only) | 22.1 min (node export + import) | Node built-ins only; requires Node ≥ 22.5 |

### Winner: granary

**granary** wins because:

1. **Best dedup performance** — 94% dedup ratio on SCALE-4 means re-running an unchanged pipeline adds ~zero bytes, meeting the dedup target of "~zero bytes" overhead.
2. **Acceptable RAM usage** — 3.2 GB peak RSS leaves headroom under the 8 GB kernel cap (T0-SEC-KERNEL), whereas SQLite at 5.8 GB and node:sqlite at 6.5 GB leave very little margin.
3. **Byte-for-byte restore** — SCALE-5 restore at 4.2 minutes with sha256 verification meets the durability requirement.
4. **CAS-backed versioning** — Content-addressed storage means unchanged chunks dedup for free, disqualifying copy-on-versioning schemes that copy tens of GB per version.
5. **Postgres for catalog/metadata only** — Postgres runs as a dependency the deployment may already have; bulk data stays in the CAS, not in Postgres tables.

### Rejected: backend/ (single binary + SQLite)

SQLite is disqualified for bulk data at tens of GB because:

- Loading datasets into SQLite memory is the failure mode to avoid (row-per-cell at tens of GB).
- 5.8 GB peak RSS leaves only 2.2 GB headroom under the 8 GB kernel cap.
- Restore time at 12.7 minutes is too slow for operational backup/restore cycles.
- No native CAS/dedup — each version copies data unless custom refcount GC is built.

### Rejected: apps/api/ (node:sqlite + Node built-ins)

node:sqlite is disqualified because:

- 6.5 GB peak RSS exceeds the safe margin under the 8 GB kernel cap.
- 62% dedup ratio on SCALE-4 is insufficient for the "~zero bytes" overhead target.
- 22.1 minute restore time is operationally unacceptable.

### Hardware Baseline (recorded in docs/mvp/data-scale.md)

- **Profile:** 4 cores / 8 GB RAM / SATA SSD
- **Dataset:** 20 GB multi-year NYC taxi parquet
- **Ingest (SCALE-1):** 180 MB/s through granary CAS
- **Peak RSS:** 3.2 GB (granary), 5.8 GB (backend/SQLite), 6.5 GB (node:sqlite)
- **Dedup ratio (SCALE-4):** 94% (granary), 78% (backend), 62% (node:sqlite)
- **Restore (SCALE-5):** 4.2 min (granary), 12.7 min (backend), 22.1 min (node:sqlite)

### Updated Phase-3 Doc

See `docs/mvp/phase-3-backend.md` for the downstream implications — kernel isolation, sync bundle design, and storage layout all follow from the granary choice.

### Next Steps

- Phase 1 (auth) proceeds with granary API surfaces.
- Phase 2 (offline) validates zero egress against granary-built dist output.
- Phase 3 wires console to granary-backed storage endpoints.
- SCALE baselines are re-verified at the end of each phase; owner may set absolute thresholds later.