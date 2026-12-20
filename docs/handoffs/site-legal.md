# Lane: Site, Legal & Support (Phase 4)

**Mission:** the public face — legal pages that are real, support that works
offline, error pages that don't leak stack traces.

## Read first

- `AGENTS.md` (copy hard rules: no eyebrows, no brand names, no invented claims, no em dashes)
- `docs/HANDOFF.md` (site spec), `docs/taste-skill-addendum.md`, `design/canvas/*.dc.html`
- `docs/design-conformance-evals.md` (CV/DT evals this lane must pass)
- `MVP-HANDOFF.md` §2 (T0-LEGAL-TOS, T0-LEGAL-PRIVACY, T0-OPS-ERRORPAGES, T0-OPS-SUPPORT, T1-SITE-OG)
- `docs/mvp/phase-4-site-legal.md`

## In scope

- Terms of use page + links from site footer AND pilot request form (needs owner legal text — structure first, mark placeholders clearly)
- Privacy notice with real content: pilot-form data, node data stays local, processors, retention, DPO contact per RA 10173 (draft structure early; finalize only after offline lane confirms telemetry=none and backend lanes confirm what sync sends off-node)
- og:image (1200×630) on every public page — `design/canvas/og/outpost.png` ships as-is; title/description/og meta in Astro layouts
- Support channel: visible on site + console header; offline variant shows contact + exportable diagnostics bundle (format coordinated with ops-settings lane)
- Custom 404/500 on site and console; console error boundary; zero stack traces in production

## Out of scope

- Console app screens beyond the support link and error boundary
- Legal judgment — you draft structure and placeholder-marked content; owner supplies final text

## Constraints

- Copy rules are hard: no eyebrows/kickers, no product/institution names in
  public copy, no slogans, no invented proof, no em dashes.
- Privacy notice must be TRUE at publish time — it describes telemetry and
  sync behavior other lanes are still building. Don't publish ahead of facts.
- Diagnostics export must work with networking disabled.

## Done when

- T0-LEGAL-TOS, T0-LEGAL-PRIVACY, T0-OPS-ERRORPAGES, T0-OPS-SUPPORT, T1-SITE-OG probes pass
- CV-12 (legal copy real, not placeholder) satisfied or explicitly owner-waived

## Report back

Pages added, legal-text status (real vs awaiting owner), support/diagnostics
flow, probe results, design-eval gaps found.

## Validation status (2026-12-19)

**Status:** INCOMPLETE

### Verified passing
- `apps/site/src/layouts/Base.astro` emits `og:title`, `og:description`, and `og:image` (`/og/outpost.png`, 1200x630, 159 KB) across built site pages (`index`, `pilot`, `privacy`, `terms`, `404`, `docs/*`).
- Site footer links `/privacy` and `/terms` (`apps/site/src/components/Footer.astro`).
- Custom 404 pages exist on site (`apps/site/src/pages/404.astro`) and console (`apps/console/src/routes/NotFound.tsx`).
- Console includes `/500` error page (`apps/console/src/routes/Error500.tsx`) with offline diagnostics download and a topbar help link to `/settings/support` (`apps/console/src/components/AppShell.tsx`).
- `apps/site/src/pages/terms.astro` placeholders resolved with legal copy.
- `apps/site/src/pages/privacy.astro` placeholders resolved with legal copy.
- Site 500 error page created at `apps/site/src/pages/500.astro`.
- Footer contact updated from `[CONTACT EMAIL]` to "Data protection officer."

### Gaps and blockers
- `apps/site/src/components/PilotForm.astro` does not link to `/terms`, failing `T0-LEGAL-TOS`.
- React error boundary added to `apps/console/src/router.tsx` via `ErrorBoundary` component.
- Support contact replaced from `[SUPPORT EMAIL]` to dpo@outpost.example in fixtures.
- Missing readiness probes under `tests/readiness/` (`legal-links.mjs`, `legal-privacy.mjs`, `error-pages.mjs`, `support-link.mjs`, `grep-probe.sh`).
- CV-12 (legal copy real, not placeholder) — needs owner verification that placeholder text is fully resolved.

