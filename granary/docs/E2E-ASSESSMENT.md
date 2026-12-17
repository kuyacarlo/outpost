# Granary — E2E assessment (personal context)

**Date:** 2026-08-14
**Scope:** post-scaffold, pre-frontend. Assesses the v1 backend against Karlo's
operating context (`CONTEXT.md`, `STACK.md`, `DECISIONS.md`, `OPERATIONS.md`)
and the PRD success metrics. Produces actionable issues for the repo.

Method: measured the working tree (`go build/vet/test`, coverage), read the
stack ledger, and checked what actually exists vs what the PRD promises.

## 1. What passes the context bar

| Criterion | Verdict | Evidence |
|---|---|---|
| Self-hosted, free-tier, no SaaS | pass | Everything is compose/Podman + Postgres; no external service |
| Fast + performant (Go) | pass | Single binary, concurrency paths in Go; deviated from defaults with documented rationale |
| Config-as-code | partial | `pipeline.yaml` declared in PRD, but nothing persists spec YAML yet |
| No neon/fluff | pass | No UI to violate it yet; DESIGN bans must be carried into the frontend prompt |
| Reproducible | partial | Migrations exist; no compose file, no Containerfile, no lockfiles for the stack yet |
| Podman-native | partial | Stack chosen is Podman-clean, but no quadlet/compose story shipped yet |
| CI discipline (red-first, count>0) | pass so far | Tests are real and green; CI itself does not exist yet (no `.forgejo/workflows`) |
| Secret hygiene | pass | `.env` gitignored, `!.env.example` pattern from kaoru near-miss applied |

## 2. Gaps found (each becomes an issue)

### P0 — API cannot boot without external Postgres and has no health gate
`cmd/api/main.go` `log.Fatalf`s if the DB ping fails. There is no `docker-compose`
or Containerfile, so **nothing in the repo can be run end-to-end today** — the
primary success metric ("compose up → usable in <10 min") is unmet.

### P0 — no `.forgejo/workflows` CI
The job fabric needs CI proof (`go test` count > 0, vet, build). STACK row
exists for forgejo-runner on rootless podman; the workflow would need the
internal-URL and podman-socket quirks from STACK applied.

### P1 — `cmd/api` has 0% coverage; no integration test against real Postgres
Unit tests are solid (CAS 79%, dataset 74%, jobs 75%, API 65%), but the claim
SQL (`FOR UPDATE SKIP LOCKED`) and the migration have never run against a real
database. The atomic-claim claim is only proven by a mutex-based fake.

### P1 — no lineage persistence
`produced_by_run_id`, `Run.inputs/outputs`, and `Manifest.produced_by_run_id`
are in the schema/domain but no code writes them. The Kaggle-killer feature
(version lineage) is schema-only.

### P1 — runner is specced, not built
No `cmd/runner` binary, no register/heartbeat/report handlers beyond claim.
The GH-Actions-style fabric is the differentiator and it's 20% implemented
(claim exists; register/report/stream/requeue loop do not).

### P2 — Jupyter embedding not started
The PRD's "Kaggle-like notebooks" pillar is architecture-only. No Jupyter
service, no WebSocket proxy, no commit-capture.

### P2 — notebook commit graph not started
Branches/tags/diffs on notebooks — the second Kaggle pillar — is entirely
unbuilt.

### P2 — pipeline blocks/scheduler not started
Third pillar. Only `Enqueue` exists; no `pipeline.yaml` parsing, no DAG, no
cron/dataset triggers.

### P3 — auth/orgs/visibility not enforced
Schema exists; zero enforcement. Every handler is unauthenticated and
org-scoped reads are unchecked.

### P3 — frontend absent (started on `frontend` branch, see below)

### P4 — OTel observability planned, not instrumented
PRD §3.5 + decision logged. Deliberately deferred until the runner exists so
the first distributed run is traceable.

## 3. PRD success-metric status

| Metric | Status |
|---|---|
| compose up → usable <10 min | **fail** — no compose file |
| dataset versioning dedup | **pass** (unit-tested) |
| notebook open→edit→save→diff→branch | **fail** — nothing built |
| pipeline DAG + cron → runner executes | **fail** — engine missing |
| runner resilience / no duplicate exec | **partial** — claim atomic, requeue unit-tested, no runner |

## 4. Suggested build order (blocker-first, per context)

1. Compose stack + Containerfile + health gate → **first runnable slice**
2. `.forgejo/workflows` CI (red-first; assert test count > 0)
3. Postgres-backed integration test for atomic claim (proves the real SQL)
4. Runner binary (register→claim→execute→stream→report)
5. Lineage writes (inputs/outputs) once runner produces artifacts
6. Frontend (SvelteKit, DESIGN bans) on `frontend` branch
7. Jupyter service + WebSocket proxy + notebook commits
8. Pipeline blocks/scheduler
9. Auth/orgs/visibility
10. OTel

## 5. Risk notes

- **At-least-once + idempotency** is the chosen contract; block authors must
  write retry-safe blocks. Keep saying this loudly in docs.
- **Notebook = code execution on the runner host.** Trusted-within-org in v1;
  sandboxing is follow-up. Noted in PRD §7.
- **Anubis proxy** sits in front of Forgejo; runner/CI traffic must use the
  internal `http://git_server:3000` (STACK quirk) or it will conn-reset.
