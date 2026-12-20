# Lane: Settings, Admin & Ops (Phase 5)

**Mission:** the node is operable by its owner — account settings, user admin,
local error visibility, and a backup/restore story that survives tens of GB.

## Read first

- `AGENTS.md`
- `MVP-HANDOFF.md` §2 (T0-OPS-SETTINGS, T0-OPS-BACKUP, T0-OPS-MONITOR, T1-ADMIN-USERS)
- `docs/mvp/phase-5-ops.md`, `docs/mvp/data-scale.md` (backup/durability sections)
- `docs/handoffs/auth-identity.md` and `backend-core.md` outputs (consume, don't rebuild)

## In scope

- User settings page: change display name AND password; password change revokes other sessions (T0-OPS-SETTINGS + T0-AUTH-SESSION)
- Admin user management: add, disable, reset users; disable kills sessions (T1-ADMIN-USERS)
- Local error log: errors captured locally, admin can view and export, bounded
  rotation (a runaway pipeline can't fill the disk); NO cloud error service
  (T0-OPS-MONITOR). Export format = the diagnostics bundle site-legal lane links to.
- Backup/restore: documented process + **timed, automated** restore test onto
  fresh hardware; measured restore time published in install docs (T0-OPS-BACKUP,
  SCALE-5)

## Out of scope

- Auth primitives (auth lane), storage engine (backend-core lane)
- Fleet/multi-node ops — one node, one lab

## Constraints

- Backup at tens of GB: filesystem snapshot or CAS-level copy, not naive
  file-by-file. Document actual RPO/RTO honestly.
- Restore test must use realistic dataset size — a 50 MB fixture proves nothing.
- Error log bounded: rotation + size cap mandatory.

## Done when

- T0-OPS-SETTINGS, T0-OPS-MONITOR probes pass; T1-ADMIN-USERS probe passes
- SCALE-5 restore measured and documented; `last_restore_test` attestation recorded
- Diagnostics export produces a bundle the support flow can consume

## Report back

Settings/admin surfaces added, error-log design, backup procedure + measured
restore numbers, probe results.

## Validation status (2026-12-19)

**Status:** INCOMPLETE

### Verified passing
- Console renders all 10 settings sections in `apps/console/src/routes/Settings.tsx`, including password change UI, users table, error log viewer, backups panel, and support diagnostics download.

### Gaps and blockers
- Account settings (`apps/console/src/routes/Settings.tsx`) cannot change display name (reads static `settingsFx.account.user.displayName`), and `POST /api/settings/password` in `apps/api/server.mjs` is a no-op stub that neither updates passwords nor revokes other sessions.
- Admin user management cannot add or disable users: the "Add user" button only swaps local button text, and no disable control or backend endpoint exists.
- Local error log (`GET /api/settings/error-log`) serves static seeded fixtures only (`apps/api/server.mjs`) with no error capture writer, rotation/size cap, or export action in `LogsSection`.
- Backup and restore controls only toggle local React state (`apps/console/src/routes/Settings.tsx`). No backup/restore runbook in `docs/`, no timed restore script, and `attestations: {}` in `.readiness/project.yaml.draft` has no `last_restore_test`.
- Missing readiness probes under `tests/readiness/` (`account-settings.mjs`, `local-error-log.mjs`, `admin-users.mjs`).

