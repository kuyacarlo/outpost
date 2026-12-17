# Outpost (working name)

Self-hosted notebooks that run as pipelines: SQL and Python cells, outputs under every cell, the same notebook scheduled as a tested pipeline, plain files in git, versioned tables, on your own hardware.

Status: monorepo — site + console implementation (`apps/`, `packages/`), design handoff (`design/`, spec: `docs/HANDOFF.md`), plus merged backends:

- `granary/` — Go data platform: CAS blob store, dataset versioning, job fabric, Postgres persistence
- `mage-databricks/` — Go gateway + Python worker: SQLite queue, DAG executor, Podman runner

Agent rules: `AGENTS.md`.
