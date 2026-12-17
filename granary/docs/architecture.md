# Granary — architecture

## Stack (decision summary)

| Layer | Choice | Why |
|---|---|---|
| Backend | **Go** | Single static binary, first-class concurrency for the runner/streaming paths, fast cold start in containers. No JVM/interpreted warm-up; matches "fast and performant". |
| Frontend | **SvelteKit** | Lightest UI runtime of the mainstream options; dashboard primarily *embeds* JupyterLab and renders lists/logs, so a fat framework is wasted weight. Tailwind for styling. |
| Metadata store | **Postgres** | Durable relational core for users/orgs/datasets/versions/runs; already the operator's norm (postgres container on homelab). |
| Blob store | **Content-addressed filesystem** (`/data/objects/<sha256>`) | Immutable, dedup-by-hash, no object-store server to run. Backend behind an interface so an S3/NFS backend can be swapped later. |
| Notebook runtime | **Embedded Jupyter server** | Battle-tested kernels/editing; we add versioning + repo on top, not a kernel. |
| Pipeline engine | **Own, standalone** | Mage's interaction model (blocks) without Mage's server/UI weight; lineage + CAS integration are the differentiator. |
| Execution fabric | **Actions-style runners** | Proven model; self-hosted; jobs are arbitrary containers. |

Rejected: FastAPI/Next.js (defaults — allowed to deviate for speed),
Django/Go-alone (frontend not specified), Pachyderm (k8s-only), embedded Mage.ai
(dependency + weight), Dolt-as-dataset-store (content-addressing chosen).

## System diagram

```mermaid
graph TB
  subgraph Client
    UI[Granary SvelteKit UI]
    CLI[granary CLI]
  end

  subgraph Server[podman/docker-compose]
    API[Go API :8080]
    JUP[Jupyter server(s) :8888+]
    PG[(Postgres)]
    OBJ[(/data/objects CAS)]
  end

  subgraph Runners[Runner agents — same host or remote]
    R1[Runner A]
    R2[Runner B]
  end

  UI -->|REST / SSE| API
  CLI -->|REST| API
  API --> PG
  API --> OBJ
  UI -->|WebSocket| JUP

  API -->|register / claim / report / stream| R1
  API -->|register / claim / report / stream| R2
```

## Data model (core)

```
User            id, email, password_hash, display_name, created_at
Org             id, name, slug
Membership      org_id, user_id, role(owner|member|viewer)
Dataset         id, org_id, name, slug, visibility, description
DatasetVersion  id, dataset_id, seq, message, author_id, tags[],
                manifest(blob_id), parent_version_id, created_at,
                produced_by_run_id  (nullable)
Blob            id(sha256), size, refcount   -- content-addressed
Manifest        blob_id, entries: [{path, blob_id, size}]  -- a manifest is itself a blob
Notebook        id, org_id, name, slug, visibility
NotebookCommit  id, notebook_id, parent_id, message, blob_id(ipynb),
                branch, author_id, created_at
Pipeline        id, org_id, name, slug, spec_yaml(blob_id), visibility
Job             id, kind(pipeline|notebook), ref, labels[],
                status(pending|claimed|running|success|failed|canceled),
                idempotency_key, runner_id, started_at, finished_at
Run             id, job_id, pipeline_id, trigger(manual|schedule|dataset),
                inputs: [dataset_version_id], outputs: [dataset_version_id],
                status, logs_tail
```

### Lineage

- `DatasetVersion.produced_by_run_id` → the run that wrote it.
- `Run.inputs[]` → dataset versions consumed.
- So: `dataset A v3 --consumed--> run 42 --produced--> dataset B v1`.
- Lineage is stored as relations (joins), not a graph DB. Query cost is fine at
  personal/team scale; a graph engine is a documented future swap if volumes
  demand it.

## Content-addressed store

- Blob key = `sha256(content)`. Layout `objects/ab/cdef...` (2-char shard) for
  filesystem sanity at 10k+ blobs.
- **Manifest-as-blob**: a dataset version's manifest (ordered `{path, hash,
  size}` list) is itself a CAS blob, so manifests are content-addressed and
  deduplicated too. Two identical datasets → one manifest blob.
- Write path: `PUT` streams to temp → hash while writing → move to final path if
  not present → increment refcount. GC (refcount=0) is a manual/admin op in v1.
- Integrity: reads verify hash before serving.

## API surface (v1, REST + SSE)

```
POST /api/v1/auth/register|login|logout
GET  /api/v1/orgs
POST /api/v1/orgs
POST /api/v1/orgs/:slug/members            (owner only)

Datasets
GET  /api/v1/orgs/:slug/datasets
POST /api/v1/orgs/:slug/datasets
GET  /api/v1/datasets/:id
POST /api/v1/datasets/:id/versions          (upload → new version)
GET  /api/v1/datasets/:id/versions
GET  /api/v1/datasets/:id/versions/:seq/diff?from=:prev
GET  /api/v1/datasets/:id/versions/:seq/files/:path
GET  /api/v1/datasets/:id/lineage

Notebooks
GET/POST /api/v1/orgs/:slug/notebooks
POST /api/v1/notebooks/:id/sessions          (spawn embedded Jupyter)
WS   /ws/notebooks/:id                       (proxy to Jupyter kernel)
POST /api/v1/notebooks/:id/commits           (versioned save)
GET  /api/v1/notebooks/:id/commits
POST /api/v1/notebooks/:id/branches
GET  /api/v1/notebooks/:id/commits/:sha/diff

Pipelines
GET/POST /api/v1/orgs/:slug/pipelines
POST /api/v1/pipelines/:id/runs              (manual trigger)
POST /api/v1/pipelines/:id/runs/schedule     (cron)
GET  /api/v1/pipelines/:id/runs

Runners
POST /api/v1/runners/register                (→ token, runner_id)
POST /api/v1/runners/:id/heartbeat
POST /api/v1/runners/:id/jobs/claim          (long-poll)
POST /api/v1/jobs/:id/logs                   (stream chunks)
POST /api/v1/jobs/:id/report                 (success/fail, artifacts)

GET  /api/v1/jobs/:id                        (SSE live logs)
```

## Runner protocol (Actions-style)

1. `register` → server issues `runner_id` + token (JWT scoped to runner).
2. Runner long-polls `jobs/claim` (30 s hold). Server returns a job or `204`.
   Job payload: `kind`, `ref` (pipeline spec blob / notebook blob), `labels`,
   `idempotency_key`, signed so the runner can fetch the spec.
3. Runner pulls spec, runs it in a container, streams `logs` chunks
   (JSON lines: `{ts, stream, level, msg}`) → server appends + fans out over SSE.
4. `report` → terminal status + produced artifact hashes. Server writes
   `Run.outputs`, links lineage, requeues on missing ack using idempotency_key.
5. Heartbeat timeout (default 60 s) → job auto-requeued (at-least-once).

## Failure modes handled

- Server dies mid-job → runner finishes, report rejected once server returns →
  rerun with same idempotency_key; DB dedups by key.
- Runner dies → heartbeat lapse requeues the job.
- Runner double-claims → job `claimed` flag is atomic (single `UPDATE ... WHERE
  status='pending' RETURNING`); concurrent claims serialize.
- Blob write interrupted → temp file discarded on error; hash-verified read.

## Observability (planned — OTel)

Because jobs execute on distributed runners, tracing is the default shape:

```
[API] --span: enqueue/job--> [runner] --span: execute/block--> [logs w/ trace_id]
         |                                              |
         +-------------- OTLP -------> [OTel Collector] --> Prometheus / Tempo / Loki
```

- Go API + runner emit OTLP via `go.opentelemetry.io/otel`; W3C `traceparent`
  propagates across the claim handoff so one run = one trace.
- Job log lines carry `trace_id`/`span_id` for trace↔log join.
- Metrics: queue depth, claim latency, runner lapses, block duration, CAS IO.
- Export target is pluggable (collector on the same compose stack by default).
  See PRD §3.5. This is a later feature, deliberately not in the v1 core.

## Deployment (compose)

```
granary-api      Go API (image: ghcr.io/.../granary-api)
granary-db       postgres:18
granary-jupyter  jupyter/base-notebook (pinned digest) + granary extension
granary-runner   granary-runner (register against API; N slots)
granary-frontend SvelteKit static build served by API or a static image
volumes: granary_pg, granary_objects:/data/objects
```

One command: `docker compose up -d` (podman-compose compatible; quadlet
conversion documented separately).
