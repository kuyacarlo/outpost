# Lane: Auth & Identity (Phase 1)

**Mission:** local accounts that work fully offline — login, first-run admin,
password reset, roles, sessions, API tokens. Blocks every user-facing lane.

## Read first

- `AGENTS.md`
- `MVP-HANDOFF.md` §2 (T0-AUTH-* rows)
- `docs/mvp/phase-1-auth.md`, `docs/mvp/dispatch.md` wave 1
- `apps/api/server.mjs` (existing node:http + node:sqlite API)
- `apps/console/src/main.tsx` (existing health-check boot flow to extend)

## In scope

- User model + argon2id hashing; login/logout; session store (persistent, survives reboot)
- First-run admin creation (no default credentials)
- Admin-issued password reset codes: offline, expiring, single-use
- Rate limiting: 429 after N failures on login and reset
- Session revocation on password change / user disable
- Role enforcement: non-admin → 403 on modules, updates, users, tokens, deletion, data policies
- API tokens: hashed at rest, shown once, scoped (read/run/admin), instant revoke
- Console `AuthProvider`, login page, route guards; site header login link

## Out of scope

- Backend execution, sync, storage internals (other lanes)
- Self-serve registration unless the owner asks — admin-created users only

## Constraints

- No external auth service, no cloud anything. In-process or DB-backed only.
- `node:sqlite` needs Node ≥ 22.5 (engines already bumped).
- Auth tables are tiny — no scale concern, but sessions MUST be persistent:
  nodes reboot (power loss is a tested scenario).
- Sequence API units: they share `apps/api/`. One route module per concern.

## Done when (probes in `tests/readiness/`)

- T0-AUTH-CORE, FIRSTRUN, RESET, HASH, RATELIMIT, SESSION, ROLES, TOKENS pass
- Unauthenticated console visit lands on login; authenticated reaches routes

**Probe tests written** (may need runtime verification):
- `tests/readiness/auth-core.mjs` — Login & logout flow
- `tests/readiness/auth-reset.mjs` — Password reset with codes
- `tests/readiness/auth-hash.mjs` — Password hashing verification
- `tests/readiness/auth-ratelimit.mjs` — 429 after N failures
- `tests/readiness/auth-roles.mjs` — Non-admin 403 enforcement
- `tests/readiness/api-tokens.mjs` — Token creation, scope, revocation
- `tests/readiness/auth-session.mjs` — Password change revokes other sessions
- `tests/readiness/first-run-admin.mjs` — First-boot admin creation

## Report back

Endpoints added, session/token storage schema, files touched, probe results,
any check deferred and why.
