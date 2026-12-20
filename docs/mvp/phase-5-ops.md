# Phase 5 — User Settings & Ops

**Weeks:** 5–6
**Discharges:** T0-OPS-SETTINGS, T0-OPS-BACKUP, T0-OPS-MONITOR,
T1-ADMIN-USERS (feeds from Phase 1 auth)

## Tasks

- [ ] User settings page: change display name AND password (T0-OPS-SETTINGS). Password change must revoke other sessions (T0-AUTH-SESSION).
- [ ] Admin user management: add, disable, reset users (T1-ADMIN-USERS). Disable must kill sessions.
- [ ] Local error log: errors captured to a local log the admin can view and export; no cloud error service (T0-OPS-MONITOR). Console surfaces a viewer; export produces the diagnostics bundle referenced by T0-OPS-SUPPORT.
- [ ] Backup/restore: documented backup process + **timed, automated** restore test onto fresh hardware (`last_restore_test` attestation, T0-OPS-BACKUP). At tens of GB, restore *time* is the user's real recovery plan — measure it and print the number in the install docs.

## Deliverables

- Console settings + admin UI
- Error log writer in the API/backend + viewer/export in console
- `docs/` backup & restore runbook
- Restore-test attestation recorded in `.readiness/` per harness convention

## Scale notes (see data-scale.md)

- Backup at tens of GB cannot be "copy the data dir" naively: use filesystem snapshots or the CAS's integrity-checked copy; document RPO/RTO honestly.
- The restore test must use a realistic dataset size — a 50 MB fixture proves nothing about a 40 GB node. Budget disk and time for this; it's the check most likely to be quietly skipped.
- Error log must stay bounded (rotation/size cap) — a pipeline node generating errors mid-run can fill a disk fast.
