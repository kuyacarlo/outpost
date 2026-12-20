# Outpost local API

`apps/api/server.mjs` is a dependency-free Node HTTP server (Node >= 22,
built-in `node:sqlite`) that serves the console API, persists mutable state in
SQLite and serves the built site + console on the same origin.

## Run

```sh
pnpm -r build
node apps/api/server.mjs --port 8090 --db ./data/outpost.db
```

Then open `http://127.0.0.1:8090/` for the site and `/login` for the console.
Useful flags: `--host` (default `127.0.0.1`), `--port` (default `8090`),
`--db` (default `./data/outpost.db`), `--site-dist`, `--console-dist`.

## Behavior

- Session auth uses an `outpost_session` HttpOnly cookie. `GET
  /api/auth/session` returns `{data:{session, firstBoot}}`; `POST
  /api/auth/login` accepts seeded fixture users with any non-empty password
  (matching the MSW contract) and locks out after five unknown attempts.
- Mutable state lives in a SQLite key/value table: sessions, runs, pipeline
  last-run, modules, API tokens, sync retries, welcome steps and reset-code use.
  Restarting the process keeps the state.
- `GET /api/healthz` returns `{ok:true}`; the console probes it at boot and
  only enables MSW when no real backend answers.
- All console endpoints mirror the shapes in `apps/console/src/api/msw/handlers.ts`
  (`{data: ...}` for lists, plain objects for single resources).

## Routes

- Auth: `GET /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/logout`,
  `POST /api/auth/reset`, `POST /api/auth/first-boot`, `GET /api/auth/reset-code`
- Meta: `GET /api/meta`, `GET /api/overview`, `GET /api/diagnostics`
- Pipelines: `GET /api/pipelines`, `GET /api/pipelines/{id}`,
  `POST /api/pipelines/{id}/run`, `POST /api/pipelines/ask`
- Notebooks: `GET /api/notebooks`, `GET /api/notebooks/{id}`,
  `POST /api/notebooks/{id}/run`
- Tables: `GET /api/tables/catalog`, `GET /api/tables`,
  `GET /api/tables/{ns}/{name}`, `POST /api/tables/{ns}/{name}/export`
- Sync: `GET /api/sync`, `POST /api/sync/retry`, `POST /api/sync/export-usb`
- Settings: `GET/PATCH /api/settings/modules`, `GET /api/settings/{system,backups,api-tokens,error-log,users}`,
  `POST /api/settings/api-tokens`, `POST /api/settings/api-tokens/{id}/revoke`,
  `POST /api/settings/users/{id}/reset-code`, `POST /api/settings/password`,
  `DELETE /api/settings/delete-data`
- Welcome: `GET /api/welcome`, `POST /api/welcome/{step}/done`
