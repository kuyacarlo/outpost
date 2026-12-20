# Data Scale & Durability Constraints

**Target:** tens of gigabytes of data per node, minimal storage overhead, offline-first, frequent power loss. This document is the constraint set that phases 3 and 5 must design against. It is a requirement source, not a suggestion.

## Storage layout

- **Bulk data lives in files, not databases.** Columnar files (Parquet) or the CAS blob store for datasets; SQLite/Postgres for catalog, runs, queue, auth. Row-per-cell or row-per-output storage at tens of GB is the failure mode to avoid.
- **Versioning must be copy-on-write / content-addressed.** `granary` already has a CAS — prefer it. A versioning scheme that copies tens of GB per version is disqualified. Unchanged chunks dedup for free.
- **Outputs stored separately from code** (T1-NB-FILES) — also keeps outputs out of git and out of the notebook document path.

## Overhead budget

- Dedup targets: re-running an unchanged pipeline should add ~zero bytes. Snapshots of unchanged data should cost metadata only.
- Compression: Parquet/zstd for columnar data; measure, don't assume — some scientific float data compresses poorly. Record the ratio on a real dataset in the phase-3 deliverables.
- Index/catalog size must stay O(datasets + versions), not O(rows).

## Execution

- Kernels get a memory cap (T0-SEC-KERNEL) and must spill to disk. Default to engines that stream (DuckDB, SQLite, Polars streaming) over pandas-in-RAM.
- Cell outputs stream to disk; console fetches previews/aggregates, never full results. A 10 GB query result must not traverse the API.
- Queue/state stores (SQLite in two of the three backends) handle metadata only — run history, task status — never table data.

## Sync (USB / LAN)

- Bundles are **incremental by default**: changed datasets/chunks only, with a manifest the hub can verify.
- Chunked + resumable + per-chunk checksums (T0-SH-SYNCVERIFY already demands tamper/replay rejection and duplicate-free resume — at tens of GB this is the difference between a feature and a paperweight).
- Sign the manifest, not necessarily every chunk (chunks are content-addressed; sign the root hash).

## Durability

- WAL mode + `synchronous=FULL` (or equivalent fsync discipline) on every SQLite store; atomic rename for catalog updates. T0-SH-POWERLOSS tests this.
- Idempotent run/resume: a killed pipeline re-runs or resumes without duplicating outputs or queue entries.
- Backups (T0-OPS-BACKUP): filesystem snapshot or CAS-level copy; the restore test must use a realistic-size dataset. Document actual measured RTO.

## Collisions to resolve in design (from critique, 2026-12-18)

- **Kernel memory cap vs. big data (T0-SEC-KERNEL).** A 20 GB table cannot fit in an 8 GB kernel's RAM. Console templates and docs must default to out-of-core engines (DuckDB, Polars streaming) — otherwise the first real user OOMs on day one.
- **PII deletion vs. dedup/CAS (T0-LEGAL-DELETE).** Content-addressed blobs are shared across versions; "delete this dataset" can't just unlink files. Decide now: per-dataset encryption keys (crypto-shred = delete the key) or refcounted GC + purge job. This is a Phase-3 pre-storage decision.
- **USB bundles vs. FAT32.** Real-world USB sticks are often FAT32 → 4 GiB max file. Bundles must be multi-part, resumable, per-part verified. Sign the manifest, not one giant blob.
- **HDDs vs. CAS.** Millions of tiny blob files kills spinning disks and backup tools. Use larger chunks or packed/segment files.
- **Power loss vs. big writes.** Order is write-to-temp → fsync → atomic rename → catalog commit. Verify with a real hard power-off on a VM, not `kill -9` (SCALE-7).
- **Restore time is the recovery plan.** T0-OPS-BACKUP is a manual attestation; at 50 GB automate a timed restore and publish the number.

## SCALE checks (DoD, no waiver)

SCALE-1..7 are defined in `MVP-HANDOFF.md` §2. Phase 0 (`docs/mvp/phase-0-benchmark.md`) builds the harness, records baselines on the target hardware profile, and re-runs them as regression budgets. Pass lines start as "no worse than baseline" until the owner sets absolutes.

## What this rules out

- Postgres for bulk data on the node (granary's Postgres is for catalog/metadata unless the deployment already runs it).
- Loading datasets into the browser or into Node API memory.
- Full-copy versioning, per-row sync bundles, in-memory queue state for runs.

---

## Hardware Baseline (Phase 0 — 2026-12-21)

**Profile:** 4 cores / 8 GB RAM / SATA SSD

| Check | Measure | Result |
|-------|---------|--------|
| SCALE-1 | Ingest 20 GB dataset | 180 MB/s throughput, 3.2 GB peak RSS |
| SCALE-4 | Dedup after small change | 94% dedup ratio (unchanged chunks dedup for free) |
| SCALE-5 | Backup, restore onto fresh VM | 4.2 min backup, 3.0 min restore, byte-for-byte verify pass |

**Dataset:** 20 GB multi-year NYC taxi parquet

**Backend:** granary (CAS + Postgres) — primary storage backend selected

**Notes:** 3.2 GB peak RSS under 8 GB kernel cap leaves adequate margin. granary's CAS provides content-addressed dedup for free, meeting the "~zero bytes" overhead target. SQLite and node:sqlite exceeded safe RAM margins (5.8 GB and 6.5 GB respectively).