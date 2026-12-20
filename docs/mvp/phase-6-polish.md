# Phase 6 — Polish, Audits & Install Proof

**Weeks:** 6–7 · **Gate phase: nothing ships until this is green**
**Discharges:** T0-SH-INSTALL, T1-ONBOARD-EMPTY, T1-A11Y-BASICS, T1-SEC-DEPS,
T1-DEV-APIKEYS (UI polish on Phase-1 tokens), T1-SITE-OG verification

## Tasks

- [ ] **Design-conformance evals.** Build the harness in `tests/design/` per
  `docs/design-conformance-evals.md` (DT → SP → SM → CV → AX → PF → XB order).
  Baselines come from the canvas, never the app.
- [ ] **One design-partner pilot.** Pick ONE lab (reachable via Seekers Guild /
  BulSU / PyTorch chapter networks), one real dataset, async check-ins, one
  written feedback doc. Not three shallow pilots.
- [ ] Write all `tests/readiness/` probes named in `.readiness/checks.yaml.draft` (they don't exist yet). Dry-run under `READINESS_PHASE=compile`; human promotes the registry.
- [ ] Clean-VM offline install: follow the install doc on a fresh VM with networking disabled (T0-SH-INSTALL, probe `clean-vm-offline-install.sh`).
- [ ] Empty states + first-run path on every console screen (T1-ONBOARD-EMPTY).
- [ ] axe-core pass on site and console routes; fix serious violations (T1-A11Y-BASICS).
- [ ] `pnpm audit` + `pip-audit`: no high/critical (T1-SEC-DEPS).
- [ ] API token management UI: create, scope, revoke (T1-DEV-APIKEYS on top of T0-AUTH-TOKENS).
- [ ] Final sweep: `scripts/check-offline.mjs`, `gitleaks detect`, full T0/T1 probe run.

## Deliverables

- `tests/readiness/` probe suite covering every check in the registry
- Install doc verified end-to-end offline
- Audit reports clean
- MVP sign-off: owner promotes `.readiness/project.yaml.draft`

## Notes

- This phase exists to *prove*, not to add features. If a T0 fails here, it goes
  back to the owning phase — don't patch probes to pass.
- The clean-VM test needs the install doc to be written early (Phase 3 at the
  latest); writing it in week 6 guarantees a bad doc.
