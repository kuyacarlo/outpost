# Outpost — MVP KPIs and Evals

Created 2026-12-18 before the local API and MVP eval implementation.
`scripts/eval-mvp.sh` is the executable contract. A KPI is met only when its
check passes on a clean run.

| KPI | Metric | Threshold | Eval |
|---|---|---|---|
| O1 workspace tests | Existing token, UI, fixture and console route tests still pass | 0 failures | `pnpm -r test` |
| O2 workspace build | Site and console build cleanly with local assets only | exit 0 | `pnpm -r build` |
| O3 API contract | Local API covers auth/session, pipelines, notebooks, tables, sync, settings, tokens, welcome and diagnostics | all contract tests pass | `node --test apps/api/test/*.test.mjs` |
| O4 persistence | Users, sessions, runs, module toggles, tokens and welcome state survive an API restart | both checks | API tests + E2E restart check |
| O5 offline runtime | Built site and console reference no CDN, font service, analytics or LLM host; all fonts are bundled locally | 0 external requests | `node scripts/check-offline.mjs` + E2E request log |
| O6 end-to-end | Chromium walks site routes, sign-in, overview, pipeline run, tables, notebooks, sync, settings, welcome and mobile width against the real API | all journeys pass | `node tests/e2e/run.mjs` |
| O7 no placeholder backend | Console talks to the real local API when present and falls back to MSW only when no backend answers | health probe + E2E | API health probe in console boot + E2E |

## Verification commands

```sh
pnpm -r test
pnpm -r build
node --test apps/api/test/*.test.mjs
node scripts/check-offline.mjs
node tests/e2e/run.mjs
bash scripts/eval-mvp.sh
```
