# Granary — decision log

Append-only. Newest last. Every durable choice the next agent inherits goes
here: why chosen, what was rejected, what went wrong. This file exists so a
fresh agent does not re-derive cost that is already paid.

## 2026-08-14 — Project kickoff: build, not compose

- **Chose**: Build a single self-hosted platform (Granary) combining dataset
  repo + versioned notebooks + pipelines with Actions-style runners.
- **Rejected**: Composing Dolt + Forgejo-LFS + jupytext into the existing forge;
  using Pachyderm; embedding Mage.ai.
- **Why**: Operator explicitly asked for a Kaggle-like platform (multi-user,
  notebooks versioned, data repository) plus Mage-like pipelines. Research
  showed nothing self-hostable in plain Docker does all three. Pachyderm is
  k8s-only. Composing four tools gives four UIs, four auths, no unified lineage.
- **Evidence**: Session 2026-08-14; PRD.md §1 table.
- **Implication**: Treat Granary as the home for dataset/notebook/pipeline work
  going forward. Do not bolt lineage onto the forge.

## 2026-08-14 — Stack: Go backend, SvelteKit frontend

- **Chose**: Go for the API core; SvelteKit (+Tailwind) for the dashboard.
- **Rejected**: FastAPI/Next.js (operator's greenfield defaults, but explicitly
  waived: "feel free to deviate... so long as the end product is fast and
  performant"); Django/Go-alone.
- **Why**: The heavy paths (runner claim/stream, notebook WebSocket proxying,
  CAS blob IO) are concurrency- and latency-sensitive; a static Go binary
  starts instantly and streams cheaply. The UI is mostly an embed host for
  JupyterLab plus lists/logs — SvelteKit ships the smallest runtime of the
  mainstream choices.
- **Evidence**: Operator answers 2026-08-14 (stack question); environment has
  go1.26.4, node 22, pnpm 10.33.
- **Implication**: Keep the backend in Go; do not port to Python/Node unless a
  measured bottleneck forces it. Document before moving.

## 2026-08-14 — Notebooks: embed Jupyter, do not write an editor

- **Chose**: Embedded Jupyter server per notebook; Granary adds versioning,
  branching, diff on top.
- **Rejected**: Building a custom cell editor + kernel bridge.
- **Why**: Kernels, execution, rendering, completions are years of mature
  engineering. Writing our own makes every one of those our bug. Embedding
  gives real notebooks day one; versioning is a metadata layer, which is our
  actual product.
- **Evidence**: Operator answer (Embed Jupyter, Recommended); PRD §3.2.
- **Implication**: The notebook feature is "Jupyter + commit graph", never
  "our kernel".

## 2026-08-14 — Pipelines: own standalone engine, Mage interaction model

- **Chose**: Own block-based pipeline engine (Python/SQL/shell blocks, DAG,
  cron + dataset triggers, run history) with lineage + CAS integration.
- **Rejected**: Embedding Mage.ai as a subsystem; writing it as a sidecar.
- **Why**: Operator selected "standalone, but better". Embedding Mage means
  depending on its server/UI/version cadence and bolting lineage onto a
  foreign scheduler. A lean own engine keeps lineage + CAS in one core and one
  codebase; Mage's *interaction model* (blocks, notebook-style grid) is what we
  replicate, not its implementation.
- **Evidence**: Operator answer (standalone, 2 but better); PRD §3.3.
- **Implication**: Blocks store as `pipeline.yaml` (config-as-code), not a DB
  blob. Scheduling lives in the Go core.

## 2026-08-14 — Runners: Actions-style, built in

- **Chose**: Runner agents (register/claim/execute/report/stream) built into
  Granary, Actions/GitLab-runner model.
- **Rejected**: A queue broker (Redis/Celery/RabbitMQ) as the job fabric;
  shelling out to a hosted CI.
- **Why**: Jobs are arbitrary containers; the Actions model is proven and
  self-hosted; a broker would add a service to run and still need our own
  claim/ack semantics on top. Long-poll claim + atomic status flip +
  idempotency key gives at-least-once without infra.
- **Evidence**: Operator: "do create sth like those gh actions runners... or at
  least plan it out"; architecture.md runner section.
- **Implication**: Runner protocol is part of the API surface (documented), not
  an internal detail. New executor backends = new runner containers, not new
  server code.

## 2026-08-14 — Datasets: content-addressed, manifest-as-blob

- **Chose**: SHA-256 content-addressed blob store; dataset version = CAS
  manifest blob ({path, hash, size} list) + metadata row.
- **Rejected**: Dolt as the dataset store; MinIO as the default object store.
- **Why**: CAS gives free dedup and immutable versions (a changed file rewrites
  one blob; unchanged files share blobs). Manifest-as-blob means identical
  datasets dedup to one manifest. MinIO rejected on operator preference; the
  blob backend sits behind an interface so a different object store can be
  added later without touching callers.
- **Evidence**: Operator answer (content-addressed); MinIO reject stated in
  session; architecture.md CAS section.
- **Implication**: Never mutate a blob. GC is refcount-based and manual in v1.

## 2026-08-14 — Execution semantics: at-least-once + idempotency keys

- **Chose**: At-least-once job execution; jobs carry idempotency_keys; DB
  dedups retries.
- **Rejected**: Exactly-once via a consensus/log system.
- **Why**: Exactly-once requires a distributed log (or transactional
  outbox+locking) that is disproportionate for personal/team scale. At-least-
  once + idempotency + convention that blocks are side-effect-free-or-keyed
  is the standard pragmatic answer.
- **Evidence**: PRD §7 risk; architecture.md failure-modes.
- **Implication**: Pipeline authors must treat their blocks as retry-safe.
  Do not silently promise exactly-once in docs.

## 2026-08-14 — Concurrency control for job claims

- **Chose**: Atomic `UPDATE ... WHERE status='pending' RETURNING` as the claim
  gate.
- **Rejected**: Application-level mutex or advisory-lock dance.
- **Why**: Single-row atomic transition is exactly-once-safe for the claim step
  (only one claimant wins), needs no extra infra, and Postgres already does it.
- **Evidence**: architecture.md failure-modes.
- **Implication**: Any second claim path must go through the same atomic flip;
  never a read-then-write.

## 2026-08-14 — API dataset upload: raw text, not base64

- **Chose**: Dataset version uploads accept `files` as `map[string]string`
  (raw UTF-8 file content) in the JSON body.
- **Rejected**: `map[string][]byte` — Go decodes `[]byte` JSON as **base64**,
  so a plain text file like `"AAAA-changed"` fails decode with
  `illegal base64 data`. This silently broke the v2 upload in the API test
  until the decode was debugged in isolation.
- **Why**: Text is the honest v1 contract (CSV/JSON/etc.). Binary formats
  (parquet/images) move to multipart later.
- **Evidence**: `TestCreateVersionAndDiff` returned 400 on v2; isolated with a
  debug test showing `illegal base64 data at input byte 4`.
- **Implication**: Never use `[]byte` in a JSON DTO unless base64 is intended
  and documented. Add a decode smoke test when a new body struct ships.

## 2026-08-14 — Observability: OpenTelemetry, added as planned feature

- **Chose**: OTLP emission from API + runner (traces/metrics/logs joined by
  trace_id), exported to a self-hosted collector; planned, not v1 core.
- **Rejected**: Vendor SDK (Datadog/NewRelic); app-specific metrics endpoint
  hand-rolled.
- **Why**: Runners are distributed agents — a run spans server + runner, so
  tracing is the natural shape and W3C trace context is the standard handoff.
  Emitting OTLP stops at the protocol boundary; the backend is pluggable.
- **Evidence**: User request 2026-08-14 ("since this has runners, also add
  observability via otel"); PRD §3.5; architecture.md observability section.
- **Implication**: Do not bolt tracing into the v1 core; wire it when the
  runner exists so the first distributed run is traceable. Keep log lines
  structured (JSON) from day one so trace join works later.

## Failures / lessons (so far)

- **2026-08-14 — formy relocation swallowed its real `.git`**:
  `mv Projects/formy/* Projects/formy/.git*` moved working files but the real
  `.git` stayed behind while a stale clone's `.git` sat in the destination;
  git then reported an ancient "Initial commit". Resolved by moving the correct
  `.git` into place and verifying against the pre-move log. Lesson: when moving
  a repo, move `.git` by name explicitly and re-verify `git log` at the target,
  never trust the directory listing after a glob move.
- **2026-08-14 — kaoru bot `.env` nearly committed**: initial `.gitignore` did
  not cover `.env`; a real Discord token was one `git add` away from the first
  commit. Caught in review, fixed before commit. Lesson: secret-bearing repos
  get the `.env*`/`!.env.example` block checked before the first commit, and a
  `git check-ignore` assertion is part of the pre-commit checklist.
