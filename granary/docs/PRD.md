# Granary — self-hosted data science platform

> Working name **Granary** (provisional — storehouse for data). Rename is a
> find-and-replace; nothing in the architecture depends on it.

## 1. What it is

A self-hostable, multi-user platform that combines the three jobs a data person
does on separate tools today:

1. **Data repository** — versioned datasets, like Kaggle. Upload, browse,
   download, and version data files with deduplication and lineage.
2. **Notebooks** — run and version notebooks, like Kaggle. Real Jupyter kernels
   behind the scenes; every save is a versioned commit you can branch and diff.
3. **Pipelines** — build, schedule, and run data pipelines in a notebook-style
   block UI, like Mage.ai — but standalone and self-hosted, with GitHub
   Actions-style runners that execute jobs in containers.

One `docker compose up` (podman-compatible) gives an instance a team can self-host.

### Position

| | Kaggle | Mage.ai | Pachyderm | **Granary** |
|---|---|---|---|---|
| Self-hostable in Docker | no | yes | k8s only | **yes** |
| Dataset repo + versioning | yes | no | yes (k8s) | **yes** |
| Notebooks versioned | yes | no | no | **yes** |
| Pipeline blocks + scheduling | no | yes | yes | **yes** |
| GitHub-style runners | no | no | no | **yes** |

The gap: nothing does all three self-hosted in plain Docker. Pachyderm gets
closest on data+pipelines but needs Kubernetes. Kaggle has the repo+notebooks but
is SaaS. Mage has pipelines but no dataset repo and no notebook versioning.

## 2. Users and personas

**v1 is multi-user** (per decision): orgs + members + roles, public/private
assets. Personas:

- **Data owner** — uploads/versions datasets, controls visibility.
- **Data scientist / analyst** — browses datasets, runs notebooks against them.
- **Pipeline builder** — assembles block pipelines, schedules them.
- **Admin** — manages users, orgs, runners, storage limits.

Auth: single account model, org membership, roles (owner / member / viewer).
No billing, no plans, no quota metering in v1 — self-hosters bring their own
storage discipline.

## 3. Feature set

### 3.1 Data repository (Kaggle-like)

- **Upload** datasets via web UI, `granary` CLI, or HTTP API. Files stored
  **content-addressed** (SHA-256), so re-uploading the same bytes costs nothing.
- **Versioning**: a dataset is an ordered series of immutable versions. Each
  version = a manifest (file → hash + size + path) + metadata (author, message,
  timestamp, tags). Diff any two versions: added/removed/changed files, with
  byte-level changed-file listing.
- **Browse**: per-dataset file tree, per-version view, search across datasets.
- **Lineage**: a dataset version records *which pipeline run produced it*, and a
  pipeline run records *which dataset versions it consumed*. Bidirectional.
- **Visibility**: private / org / public.

### 3.2 Notebooks (Kaggle-like)

- **Embedded Jupyter**: each notebook runs in a real Jupyter server (kernel per
  session), surfaced in the Granary UI. No re-inventing kernels.
- **Versioned saves**: every save in the notebook editor creates a commit in the
  notebook's version history (branchable). Notebooks are stored as
  content-addressed `.ipynb` blobs; commits are metadata.
- **Diff**: structure-aware notebook diff (cells added/removed/changed) rather
  than raw JSON diff.
- **Branch/tag** notebook versions; pin a notebook to a dataset version to make
  the run reproducible.
- **Notebook runs**: like Kaggle, a notebook can be executed headless on a
  runner as a job (see pipelines).

### 3.3 Pipelines (Mage-like, standalone)

- **Block editor**: notebook-style block grid (Python / SQL / shell). Blocks
  compose into a pipeline DAG (upstream/downstream), mirroring Mage's block UI.
- **Standalone engine**: Granary owns scheduling and execution. It does not
  embed Mage.ai; it implements the same interaction model with a leaner core.
- **Triggers**: manual, schedule (cron), or dataset-change (a new dataset
  version of a watched asset starts a run).
- **Runs**: full history with logs, status transitions, retries, cancellation.
  A run records its consumed/produced dataset versions for lineage.
- **Blocks as code**: pipelines are stored as declarative YAML
  (`pipeline.yaml`), git-versioned inside the platform — config-as-code, not a
  binary blob in a DB.

### 3.4 Runners (GitHub Actions-style)
The execution fabric. Runner agents are separate processes/containers that
register with the Granary server, claim jobs, stream logs, and report results —
the same model as GitHub Actions runners or GitLab runners.

- **Register**: a runner starts, registers (generates a token), and long-polls
  for work. Runners can be ephemeral (CI-style) or persistent.
- **Claim/execute/report**: server hands a job (pipeline run or notebook run)
  to a runner; runner executes it in a container; streams structured log lines
  back; reports terminal status and produced artifacts.
- **Labels**: runners advertise labels (`gpu`, `arm`, `big-mem`); jobs declare
  required labels; the server matches.
- **Concurrency**: one job per runner slot; runners expose N slots.

Rationale for building runners in rather than using a queue service: self-hosted
containers are the user's default, jobs are arbitrary containers, and the
pattern is well-proven (Actions/Lab/GitLab). No vendor dependency.

### 3.5 Observability (OpenTelemetry — planned)

Runners are distributed agents; a job can execute on any of them. That makes
tracing the default observability shape:

- **Traces**: a pipeline run → per-block spans → runner claim/execution/logs,
  propagated across server and runner via W3C trace context. Full run waterfall
  in one view.
- **Metrics**: job queue depth, claim latency, runner heartbeat lapses,
  execution duration per block/kind/label, CAS IO (blobs written/read, bytes).
- **Logs**: structured JSON lines already streamed by jobs; tagged with
  trace_id/span_id so logs join the trace.
- **Export**: OTLP to a self-hosted collector (e.g. Grafana Alloy / OTel
  collector) → Prometheus + Tempo/Loki, or any OTLP backend. No vendor lock;
  the API/runner emit OTLP and stop there.

Out of scope for v1 (noted as later work): dashboard, alerting rules, retention
policy, tracing the embedded Jupyter sessions beyond notebook-run spans.

## 4. Non-goals (v1 explicitly out)

- Competitions, leaderboards, voting/kernels public-feed.
- Billing, plans, usage metering, multi-tenant quotas.
- Model registry / MLOps artifact store (may follow later).
- Editing notebooks in a from-scratch editor — we embed Jupyter.
- Kubernetes deployment — v1 is docker-compose only.
- MLflow/experiment tracking.

## 5. Success metrics

- `docker compose up` on a fresh host → usable instance in under 10 minutes.
- Dataset versioning: uploading a changed 1 GB dataset stores only the delta
  (CAS dedup) — new-version storage cost is proportional to changed bytes.
- Notebook flow: open → edit → save → diff → branch round-trips through the UI
  and API.
- Pipeline flow: 3-block DAG + cron trigger → a runner executes it; lineage
  shows input dataset → run → output dataset.
- Runner resilience: server restart mid-job requeues/reconnects without
  duplicate execution (at-least-once with idempotency keys).

## 6. Out-of-scope decisions pending

- Object storage backend for blobs: default is a mounted volume
  (`/data/objects`) CAS layout; pluggable backend interface so an S3-compatible
  or NFS store can be added later. MinIO is rejected as a default (operator
  preference); the CAS layer is backend-agnostic so nothing prevents a different
  object store later.

## 7. Risks / open questions

- **At-least-once vs exactly-once** job execution: exactly-once needs a
  consensus/log system (overkill for v1). Chosen: at-least-once + idempotency
  keys + side-effect-free-by-convention blocks. Documented in DECISIONS.md.
- **Notebook kernel isolation**: kernels run inside runner containers; a user
  with notebook execution has code execution on the host running that runner.
  v1 treats notebook code as trusted within the org; a sandboxing story
  (gVisor/rootless) is a follow-up.
- **Jupyter version drift**: embedded Jupyter server pinned via image digest.
