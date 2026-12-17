# Granary

Self-hosted data science platform: versioned datasets, versioned notebooks,
and block pipelines with Actions-style runners — one `docker compose` stack.

Docs: `docs/PRD.md` (product), `docs/architecture.md` (system),
`docs/DECISIONS.md` (why every choice — read before extending).

## Status

v1 backend scaffold. Working today:

- **CAS blob store** — content-addressed, hash-verified, dedup by construction.
- **Dataset versioning** — sequential versions, manifest-as-blob, file diffs.
- **Job fabric** — enqueue/claim/run/report with atomic claim + requeue.
- **HTTP API** — datasets + versions + diff, job enqueue + runner claim.

Not yet: auth/orgs, Jupyter embedding, pipeline blocks, notebook commits,
frontend, runner binary, compose file.

## Layout

```
cmd/api/            entrypoint (env: GRANARY_DATABASE_URL, GRANARY_OBJECTS_DIR)
internal/api/       HTTP handlers
internal/cas/       content-addressed blob store
internal/domain/    core types
internal/dataset/   versioning + diff logic
internal/jobs/      job orchestration + runner protocol
internal/store/postgres/  persistence
migrations/         SQL schema
```

## Build / test

```
go build ./...
go test ./...
```

## Roadmap (next)

1. Auth + orgs (JWT, memberships, visibility enforcement).
2. Postgres-backed integration tests (needs a running postgres).
3. Notebook server embedding (Jupyter) + versioned commits.
4. Pipeline block spec + executor.
5. Runner binary (register/claim/execute/report loop).
6. Compose stack + quadlets.
