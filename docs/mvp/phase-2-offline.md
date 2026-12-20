# Phase 2 — Offline-First Console

**Weeks:** 2–3 · **Blocker for T0-SH-OFFLINE**
**Discharges:** T0-SH-OFFLINE, T0-SH-TELEMETRY, contributes to T0-SEC-TRANSPORT

## Tasks

- [ ] Self-host fonts: copy needed font files into `apps/console/public/fonts/` (or serve from `packages/tokens` build output). No Google Fonts / Typekit.
- [ ] Audit `apps/console/src` and `apps/site/src` for external requests:
  - font CDNs, icon CDNs (jsdelivr, unpkg, cdnjs)
  - analytics (posthog, segment, mixpanel, sentry.io, GA/GTM)
  - LLM API clients (api.openai.com, api.anthropic.com, generativelanguage.googleapis.com)
  - any third-party `<script>`/`<link>`
- [ ] `scripts/check-offline.mjs` already scans built `dist/`; wire it into CI or a pre-release check. Extend its forbidden-host list if the audit finds others.
- [ ] MSW coverage: every console route must render with mocks when `realBackendAvailable()` returns false. Current handlers are partial.
- [ ] Telemetry: confirm none exists; disclose "telemetry off by default" in docs and the privacy notice (T0-SH-TELEMETRY).
- [ ] Loading / empty / error states on every console panel (foundation for T1-ONBOARD-EMPTY).
- [ ] **Demo-data indicator:** when `realBackendAvailable()` is false and MSW mocks serve data, show a persistent visible "demo data" badge on every screen. Mock mode must never be mistakable for real data in a demo or pilot.

## Deliverables

- `apps/console/public/fonts/` (or equivalent) with `@font-face` referencing local files
- Clean `check-offline.mjs` run against `apps/site/dist` and `apps/console/dist`
- Full MSW handler set mirroring the real API surface from `docs/API.md` (once reviewed)
- Console functional with networking fully disabled (manual verification + probe `tests/readiness/no-egress.mjs`)

## Scale notes

Console must never pull raw dataset rows into the browser. Even offline, tables of tens of GB need server-side aggregation/pagination before Phase 3 data views work — flag any screen that assumes small data.
