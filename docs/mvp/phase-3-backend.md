# Phase 3 — Backend Wiring, Execution, Sync, Transport

**Weeks:** 3–5 · **The heaviest phase — read `docs/mvp/data-scale.md` first**
**Discharges:** T0-SH-SYNCVERIFY, T0-SH-UPGRADE (bundle format), T0-SH-POWERLOSS,
T0-SEC-KERNEL, T0-SEC-OUTPUT, T0-LEGAL-DELETE, T0-LEGAL-NEVERSYNC,
T0-SEC-TRANSPORT; feeds T1-NB-ORDER, T1-NB-FILES

## 0. Backend decision (already made in Phase 0)

Phase 0's bake-off picked the storage/execution backend — see
`docs/mvp/backend-decision.md`. The candidates were:

| Backend | Storage | Runtime | Notes |
|---|---|---|---|
| `granary/` | Postgres + CAS blob store | needs Postgres | richest data-platform features (datasets, versioning, job fabric) |
| `mage-databricks/` | SQLite queue | Podman runner + Python worker | DAG executor |
| `backend/` ("offline-pipeline") | single SQLite + data dir | none — one binary | simplest self-hosted fit; no container runtime |

If sync ships in MVP (owner decision pending — see `MVP-HANDOFF.md` §2
post-MVP list), it gets its own phase inserted here; it is the biggest single
build in the plan. The API surface below is what the console sees regardless.

## Tasks

- [ ] `GET /api/healthz` returns `{ ok: true }` when the real backend runs (already probed by console).
- [ ] `POST /api/pipelines/{id}/run` triggers the DAG executor (console already posts this from `PipelineDetail.tsx`).
- [ ] Notebook execution: submit cells to a kernel, stream outputs back. Per-user kernel containers, no network, memory cap, no cross-user file/secret/control-socket access (T0-SEC-KERNEL — Podman per AGENTS.md).
- [ ] Output sandboxing: HTML/JS cell outputs render in a sandboxed iframe with no access to console origin, cookies, or API token (T0-SEC-OUTPUT).
- [ ] Run order: scheduled runs execute top-to-bottom in a fresh kernel; flag notebooks whose saved outputs imply out-of-order execution (T1-NB-ORDER).
- [ ] Notebook/pipeline files save as plain `.py`/`.sql` with outputs stored separately so git diffs show code only (T1-NB-FILES).
- [ ] Sync bundles (only if sync is in MVP scope): **multi-part, resumable, per-part verified, FAT32-safe** — USB sticks cap single files at 4 GiB, so one big signed blob is disqualified. Sign the manifest/root hash; chunks are content-addressed. Hub rejects tampered/replayed; resume without duplicates (T0-SH-SYNCVERIFY, SCALE-6).
- [ ] **Deletion semantics — decide before storage code:** PII purge vs. dedup/CAS/versioned snapshots conflict (blobs are shared across versions). Choose per-dataset encryption keys (crypto-shred) or refcounted GC + purge job. Retrofitting means rewriting storage. Required by T0-LEGAL-DELETE.
- [ ] never-sync tag: datasets tagged never-sync never appear in bundles or hub writes (T0-LEGAL-NEVERSYNC).
- [ ] Power-loss consistency: killing power mid-run/mid-sync leaves tables, catalog, queue consistent after reboot (T0-SH-POWERLOSS, SCALE-7). Blob writes follow write-to-temp → fsync → atomic rename → catalog commit, in that order. Test with a real hard power-off on a VM, not just `kill -9`.
- [ ] Transport: site over HTTPS+HSTS; console over HTTPS with the node's local CA on the LAN (T0-SEC-TRANSPORT). `apps/api` is the likely static host — add TLS there.
- [ ] Update bundles: USB-carried signed bundle upgrades previous tag with data intact, rejects unsigned (T0-SH-UPGRADE).

## Deliverables

- Reviewed `docs/API.md` matching the chosen backend(s)
- Console API client wired to real endpoints; MSW handlers simulate the same shapes
- Kernel runner with isolation proven by `tests/readiness/kernel-isolation.mjs`
- Sync bundle format doc + sign/verify implementation
- `tests/readiness/` probes for each check above

## Scale notes (see data-scale.md)

- Bulk data lives in files/CAS, not in SQLite rows. SQLite (both `mage-databricks` and `backend/`) is for metadata/queue only at tens of GB.
- Cell outputs can be huge — stream to disk, cap what's kept, never hold a full result set in memory.
- Kernel memory caps must assume datasets larger than RAM: engines need disk spill (DuckDB, SQLite, or Parquet scans), not pandas-in-RAM defaults.
- Sync bundles over USB at tens of GB: incremental/delta by default, resumable chunked transfer, per-chunk checksums.
