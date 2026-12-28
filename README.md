# Outpost (working name)

Self-hosted notebooks that run as pipelines: SQL and Python cells, outputs under every cell, the same notebook scheduled as a tested pipeline, plain files in git, versioned tables, on your own hardware.

Status: monorepo — site + console implementation (`apps/`, `packages/`), design handoff (`design/`, spec: `docs/HANDOFF.md`), plus merged backends:

- `granary/` — Go data platform: CAS blob store, dataset versioning, job fabric, Postgres persistence
- `mage-databricks/` — Go gateway + Python worker: SQLite queue, DAG executor, Podman runner

Agent rules: `AGENTS.md`.

## Demo deployment

From the workspace root, `./projects/webforge/deploy/deploy-demos.sh` deploys
both projects together, including the WebForge demo service on its host.

Outpost serves the Astro landing page at `outpost.kuyacarlo.dev/` and the
React demo console at `outpost.kuyacarlo.dev/app/`. The landing navigation and
hero both link to **View demo**. The console runs its MSW fixture API and opens
directly into the demo without sign-in. The old
`console.outpost.kuyacarlo.dev` hostname redirects to `/app/`.

After Wrangler is authenticated to the intended Cloudflare account, preview
the combined site and console assets plus the legacy-host redirect:

```sh
pnpm deploy:outpost:dry-run
```

Deploy Outpost with:

```sh
pnpm deploy:outpost
```

The command builds the landing and console into one Worker, then updates the
legacy console-host redirect. It does not deploy an API service.
