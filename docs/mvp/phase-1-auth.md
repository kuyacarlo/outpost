# Phase 1 — Auth System

**Weeks:** 1–2 · **Blocker for all user-facing work**
**Discharges:** T0-AUTH-CORE, T0-AUTH-FIRSTRUN, T0-AUTH-RESET, T0-AUTH-HASH,
T0-AUTH-RATELIMIT, T0-AUTH-SESSION, T0-AUTH-ROLES, T0-AUTH-TOKENS
(feeds T1-DEV-APIKEYS, T1-ADMIN-USERS later)

## Tasks

- [ ] User model: username, password hash (argon2id), role (admin/user), display name, created_at, disabled flag. Store in the chosen backend's DB — decide storage home in Phase 3 if auth lands first, it can start in `apps/api`'s `node:sqlite` and migrate.
- [ ] `POST /api/auth/login` — validate, create session, 429 after N failures (per-username and per-IP).
- [ ] `POST /api/auth/logout` — destroy session; verify session is dead afterwards (T0-AUTH-CORE).
- [ ] First-run flow: no default credentials; first boot forces admin account creation (T0-AUTH-FIRSTRUN).
- [ ] Password reset: admin-issued codes, offline-capable, expire, single-use (T0-AUTH-RESET).
- [ ] argon2id hash + verify; grep the repo to confirm no plaintext password paths.
- [ ] Role enforcement: non-admin → 403 on modules, updates, users, API tokens, deletion, data policies (T0-AUTH-ROLES).
- [ ] Session revocation: password change or user disable kills that user's other sessions (T0-AUTH-SESSION).
- [ ] API tokens: hashed at rest, shown once, scoped (read/run/admin), revoked immediately (T0-AUTH-TOKENS).
- [ ] Console `AuthProvider` wraps all routes; unauthenticated → login page; `main.tsx` checks auth before render (extends the existing health-check boot flow).
- [ ] Site: at minimum a login link in the header.

## Deliverables

- `packages/ui` components: `LoginForm`, `RegisterForm` (if self-serve signup is in scope — otherwise admin-created only), `PasswordResetRequest`, `ResetCodeVerify`
- Auth handlers in `apps/api/server.mjs` (or the Phase-3-chosen backend)
- Auth context + route guards in `apps/console`
- Session store that survives restart (sessions in DB, not memory)

## Scale notes

Auth tables are tiny; no scale concern. Session store must be persistent — tens-of-GB nodes reboot often (T0-SH-POWERLOSS), and users should not be logged out en masse by a crash.

## Watch out

- `node:sqlite` in `apps/api` needs Node ≥ 22.5; engines currently say `>=20`.
- Rate limiting must work with no external service — in-process or DB-backed counters only.
