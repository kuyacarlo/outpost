# Lane: Transport, Sync & Updates (Phase 3b)

**Mission:** move data and code between nodes safely at tens-of-GB scale, and
serve everything over proper transport. Only runs if the owner keeps sync in
MVP scope — otherwise this lane is post-MVP and stays parked.

## Read first

- `AGENTS.md`
- `MVP-HANDOFF.md` §2 (T0-SH-SYNCVERIFY, T0-SH-UPGRADE, T0-SEC-TRANSPORT, T0-SEC-SECRETS)
- `docs/mvp/data-scale.md` — sync/bundle/durability sections
- `docs/mvp/phase-3-backend.md` (sync + transport tasks)
- `docs/handoffs/backend-core.md` (storage layout this builds on)

## In scope

- **Sync bundles: multi-part, resumable, per-part verified, FAT32-safe.**
  USB sticks cap files at 4 GiB — one big signed blob is disqualified. Sign the
  manifest/root hash; chunks content-addressed. Incremental by default.
- Hub rejects tampered/replayed bundles; interrupted transfers resume with no
  duplicates (T0-SH-SYNCVERIFY, SCALE-6)
- Update bundles: signed USB-carried upgrade, previous tag upgrades with data
  intact, unsigned rejected (T0-SH-UPGRADE)
- Transport: site HTTPS + HSTS; console HTTPS with the node's local CA on LAN
  (T0-SEC-TRANSPORT). `apps/api` is the likely TLS termination point.
- Secrets hygiene: gitleaks clean, signing keys never in repo (T0-SEC-SECRETS)

## Out of scope

- Storage engine internals (backend-core lane)
- Auth (auth-identity lane) — but tokens must be usable for hub auth

## Constraints

- Bundle format decision happens BEFORE building: multi-part layout, manifest
  schema, chunk size (HDD-friendly, not tiny), resume semantics.
- Signing keys generated on-node, never committed; document rotation.
- Works with zero outbound network — sync is USB/LAN only.

## Done when

- SCALE-6 passes: interrupt a bundle mid-transfer, resume, no duplicates/rework
- T0-SH-SYNCVERIFY, T0-SH-UPGRADE, T0-SEC-TRANSPORT, T0-SEC-SECRETS probes pass
- Bundle format documented in `docs/`

## Report back

Bundle format spec, signing approach, transport setup, probe results, SCALE-6
numbers, key-management docs.
