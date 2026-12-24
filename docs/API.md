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
  /api/auth/session` returns `{data:{session, firstBoot}}`.
- Passwords are stored as salted scrypt hashes (`$scrypt$...`) and never
  returned by the API. `POST /api/settings/password` needs a session and signs
  that account out everywhere.
- A persistent node ships with no default password: `POST /api/auth/first-boot`
  creates the admin account (closed once it has run), and admin-added accounts
  redeem an admin-issued reset code. An ephemeral in-memory node (readiness
  probes, demos) seeds the fixture accounts with the documented demo password
  `probe-pass` (`createOutpostServer({demoPassword})` overrides it).
- Login locks an account after five failed attempts for 15 minutes: the sixth
  attempt for that account returns 429, other accounts see the node-wide 423.
  `POST /api/auth/reset` returns 429 after five failed codes.
- Reset codes are single-use, bound to one user and expire after 15 minutes.
- API tokens store only a SHA-256 digest of the secret; the plaintext secret is
  returned once on creation. Tokens authenticate with `Authorization: Bearer`,
  need the `admin` scope for settings mutations, and stop working when revoked.
- Settings mutations (modules, users, API tokens, delete-data, password,
  display-name) need an admin session or an `admin`-scoped token; non-admin
  callers get 403 and anonymous callers 401.
- Mutable state lives in a SQLite key/value table: sessions, runs, pipeline
  last-run, modules, API tokens, reset codes, sync retries, welcome steps and
  purge log. Restarting the process keeps the state.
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
- Runs: `GET /api/runs/{id}`
- Notebooks: `GET /api/notebooks`, `GET /api/notebooks/{id}`,
  `POST /api/notebooks/{id}/run`
- Tables: `GET /api/tables/catalog`, `GET /api/tables`,
  `GET /api/tables/{ns}/{name}`, `POST /api/tables/{ns}/{name}/export`
- Sync: `GET /api/sync`, `POST /api/sync/retry`, `POST /api/sync/export-usb`
- Settings: `GET/PATCH /api/settings/modules`, `GET /api/settings/{system,backups,error-log}`,
  `GET/POST /api/settings/api-tokens`, `POST /api/settings/api-tokens/{id}/revoke`,
  `GET /api/settings/users`, `POST /api/settings/users/{id}/{add,disable,reset-code}`,
  `POST /api/settings/password`, `POST /api/settings/display-name`,
  `DELETE /api/settings/delete-data`
- Welcome: `GET /api/welcome`, `POST /api/welcome/{step}/done`
