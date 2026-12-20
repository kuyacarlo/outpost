# Lane: Quality Gates — Probes, Design Evals, Install Proof (Phase 6)

**Mission:** prove the MVP. This lane writes the tests that decide whether
anything ships — probes, design-conformance harness, clean-VM install, audits.

## Read first

- `AGENTS.md`
- `MVP-HANDOFF.md` §2–§4 (the full check registry and DoD)
- `.readiness/checks.yaml.draft`, `.readiness/project.yaml.draft`, `.readiness/harness.yaml`
- `docs/design-conformance-evals.md` (the full eval spec — DT/SP/SM/IX/CV/AX/PF/XB)
- `docs/mvp/phase-6-polish.md`, `docs/mvp/dispatch.md` wave 6
- `scripts/check-offline.mjs`, `tests/api.test.mjs`, `tests/e2e/run.mjs`

## In scope

- `tests/readiness/` probes for every check in `checks.yaml.draft` — they don't
  exist yet; writing them is the work. Dry-run under `READINESS_PHASE=compile`.
- `tests/design/` conformance harness: playwright-core + pixelmatch + pngjs,
  canvas-as-baseline, masked dynamic regions via `manifest.json`, viewports
  360/768/1280/1920, light+dark, Chromium/Firefox ESR/WebKit
- Clean-VM offline install verification (T0-SH-INSTALL) — install doc must
  exist by now; if it doesn't, that's a finding, not something to write blind
- T1 polish: axe-core pass, pnpm/pip audit, empty states, API-token UI
- SCALE-1..7 re-verification using the Phase-0 harness (regression check)
- One design-partner pilot: ONE lab, one real dataset, async check-ins, one
  written feedback doc (coordinate with owner — this is human-led)

## Out of scope

- Fixing what the probes find — file findings back to the owning lane
- Editing `.readiness/*.draft` outside harness audit/fix phases

## Constraints

- Probes assert real behavior, not implementation. A probe that can't fail is
  worse than none.
- Never patch a probe to pass. If the product fails, the product fails.
- Design baselines come from `design/canvas/*.dc.html`, never from the app.
- Everything runs offline.

## Done when

- Every applicable T0/T1 probe exists and runs; results recorded
- Design harness produces first baseline diff report
- Clean-VM install verified with networking disabled
- MVP DoD items 1–11 checked off with evidence

## Report back

Probe inventory vs registry (coverage %), first-run results per check,
design-gap summary, install-test outcome, pilot feedback doc location,
blockers routed to owning lanes.

## Validation status (2026-12-19)

**Status:** NOT COMPLETE

### Verified passing
- `pnpm -r test` passes across all 6 workspace projects (`apps/api`, `packages/fixtures`, `packages/tokens`, `packages/ui`, `apps/console`), including `packages/tokens/tests/no-hex.test.ts` (DT-5).
- Token regeneration check (`DT-2`) passes: `pnpm --filter @outpost/tokens build` leaves zero diff in `packages/tokens/src/generated/`.
- `ASTRO_TELEMETRY_DISABLED=1 pnpm -r build` exits 0.

### Gaps and blockers
- Probe inventory: 0 of 35 probes exist (`tests/readiness/` directory missing). `READINESS_PHASE=compile` has not been run, and `.readiness/*.draft` files remain unpromoted.
- Design conformance harness: `tests/design/` directory and `manifest.json` do not exist; no baseline diff report generated.
- `gitleaks detect --no-banner --exit-code 1` fails with 1 finding (`generic-api-key` in commit `5cceda02` at `packages/fixtures/data/settings-actions.json:11`).
- `node tests/e2e/run.mjs` fails (9 passed, 9 failed): `Overview.tsx` run-all button label drift (`Queued X of Y pipelines` vs `Queued 3 pipelines`), strict-mode duplicate heading errors on `/pipelines`, `/notebooks`, and `/sync`, settings module/token timeouts, landing page `/` overflowing horizontally by 158px at 390px width, and restart persistence failure.
- Clean-VM offline install (`T0-SH-INSTALL`) is unverified; `apps/site/src/content/docs/install.mdx` still contains `[INSTALL TIME]` and `[DRIVE SIZE]` placeholders and documents `http://outpost.local` rather than LAN HTTPS.
- Missing `axe-core` audit (`T1-A11Y-BASICS`), SCALE-1..7 re-verification run, and design-partner pilot feedback doc.

### Unverified
- `pnpm audit` and `pip-audit` (`T1-SEC-DEPS`) could not complete inside the offline sandbox (registry access blocked).
- `tests/api.test.mjs` (Go backend contract) was cancelled during `go build` in the offline sandbox.

