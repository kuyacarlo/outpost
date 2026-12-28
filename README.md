# Outpost (working name)

Self-hosted notebooks that run as pipelines: SQL and Python cells, outputs under every cell, the same notebook scheduled as a tested pipeline, plain files in git, versioned tables, on your own hardware.

Status: monorepo — site + console implementation (`apps/`, `packages/`), design handoff (`design/`, spec: `docs/HANDOFF.md`), plus merged backends:

- `granary/` — Go data platform: CAS blob store, dataset versioning, job fabric, Postgres persistence
- `mage-databricks/` — Go gateway + Python worker: SQLite queue, DAG executor, Podman runner

Agent rules: `AGENTS.md`.

## Demo deployment

From the workspace root, `./projects/webforge/deploy/deploy-demos.sh` deploys
both projects together, including the WebForge demo service on its host.

Outpost uses separate Cloudflare Workers for its Astro site and React console.
The site Worker targets the existing `outpost.kuyacarlo.dev` custom domain. The
console Worker is a static demo at `console.outpost.kuyacarlo.dev` by default;
change `apps/console/wrangler.jsonc` to retarget it. With no backend on that
Worker, the console starts its MSW fixture API.
The live console demo is linked from the site navigation at
`https://console.outpost.kuyacarlo.dev/`.

After Wrangler is authenticated to the intended Cloudflare account, preview the
site and console bundles without publishing either Worker:

```sh
pnpm deploy:outpost:dry-run
```

Deploy both Workers from their configurations with:

```sh
pnpm deploy:outpost
```

Each package command rebuilds its app before invoking Wrangler. The console
Worker hosts the MSW demo UI; it does not deploy an API service.
