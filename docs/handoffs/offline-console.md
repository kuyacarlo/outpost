# Lane: Offline-First Console (Phase 2)

**Mission:** zero outbound requests. Console and site must be fully functional
with all egress blocked — offline is a feature, not a fallback.

## Read first

- `AGENTS.md` (offline hard rule)
- `MVP-HANDOFF.md` §2 (T0-SH-OFFLINE, T0-SH-TELEMETRY)
- `docs/mvp/phase-2-offline.md`
- `scripts/check-offline.mjs` (existing egress scanner)
- `apps/console/src/api/msw/` and `realBackendAvailable()` in `main.tsx`

## In scope

- Self-host all fonts (`apps/console/public/fonts/` + `@font-face`); audit
  icon/asset sources too
- Remove every external request: font CDNs, icon CDNs, analytics, LLM API
  clients, third-party scripts/links in `apps/site/src` and `apps/console/src`
- Full MSW handler coverage: every console route renders on mocks
- Persistent visible "demo data" indicator whenever mocks serve data
- Loading/empty/error states on every console panel
- Wire `check-offline.mjs` into build/CI so egress regressions fail the build

## Out of scope

- Real backend wiring (other lanes)
- Visual redesign — match `design/canvas/`, don't invent

## Constraints

- Extend `check-offline.mjs`'s forbidden-host list if the audit finds hosts it
  misses. It must run against built `dist/` output, not just source.
- Mock mode must never be mistakable for real data (the demo badge is a
  correctness feature for pilots).
- Console must never pull raw dataset rows into the browser — flag any screen
  that assumes small data.

## Done when

- `node scripts/check-offline.mjs` clean on `apps/site/dist` + `apps/console/dist`
- Every route works with networking disabled (manual + `no-egress.mjs` probe)
- Telemetry confirmed absent; disclosure text ready for privacy notice

## Report back

External references found and removed, fonts bundled, MSW coverage gaps closed,
check-offline CI wiring, remaining risks.

## Validation status (2026-12-19)

**Status:** INCOMPLETE

### Verified passing
- `node scripts/check-offline.mjs` passes on current `dist/` output (66 built files, 36 local font files in `apps/console/dist`).
- Source scan across `apps/site/src`, `apps/console/src`, and `packages/` found zero CDN, analytics, or LLM hosts.
- Console self-hosts `@fontsource/geist-sans`, `@fontsource/geist-mono`, and `@fontsource/newsreader` (`apps/console/src/styles/base.css`).
- E2E run (`node tests/e2e/run.mjs`) recorded zero external runtime browser requests.
- MSW handlers cover auth, meta, overview, pipelines, notebooks, tables, sync, settings, welcome, and diagnostics (`apps/console/src/api/msw/handlers.ts`).
- Console panels use `QueryGate` / `Panel` loading, empty, and error states (`apps/console/src/components/shared.tsx`).

### Gaps and blockers
- Missing persistent visible "demo data" badge when mocks serve data: `backendIsReal()` is only read in `apps/console/src/routes/PipelineDetail.tsx`, not in `apps/console/src/components/AppShell.tsx`.
- `scripts/check-offline.mjs` is not wired into `.forgejo/workflows/ci.yml`.
- `apps/site` bundles 0 local font files (`apps/site/package.json` omits `@fontsource/*`).
- `pnpm -r build` fails in offline sandboxes because Astro telemetry attempts to create `~/.config/astro`; succeeds only with `ASTRO_TELEMETRY_DISABLED=1`.
- Telemetry posture still reads `[CONFIRM: no telemetry]` in `apps/site/src/pages/privacy.astro` and is not documented under `apps/site/src/content/docs/`.
- Missing `tests/readiness/no-egress.mjs` probe.

