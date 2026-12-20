# Phase 4 — Site & Legal

**Weeks:** 4–5 (can run parallel to Phase 3; legal copy is the long pole)
**Discharges:** T0-LEGAL-TOS, T0-LEGAL-PRIVACY, T0-OPS-ERRORPAGES,
T0-OPS-SUPPORT, T1-SITE-OG

## Tasks

- [ ] Terms of use page, linked from site footer **and** the pilot request form (T0-LEGAL-TOS). Owner supplies legal text; ship structure + placeholders clearly marked if text lags.
- [ ] Privacy notice with real content: pilot-form data, node data stays local, processors, retention, DPO contact per RA 10173 (T0-LEGAL-PRIVACY).
- [ ] og:image (1200×630) on every public page — `design/canvas/og/outpost.png` ships as-is per `docs/HANDOFF.md` (T1-SITE-OG). Add title/description/og meta to Astro layouts.
- [ ] Support channel visible on site and in console; offline variant shows contact + exportable diagnostics bundle (T0-OPS-SUPPORT).
- [ ] Custom 404 and 500 on both site and console; no stack traces in production mode (T0-OPS-ERRORPAGES). Astro `404.astro` exists; add console error boundary + prod error page.

## Deliverables

- Legal page templates with real or clearly-marked placeholder content
- Support link component in console header + diagnostics export (ties into T0-OPS-MONITOR in Phase 5)
- Error pages + console error boundary
- og meta in shared Astro layout

## Dependencies

- Privacy notice must accurately describe telemetry posture (Phase 2) and what sync sends off-node (Phase 3) — don't publish before those are settled.
- Diagnostics export format should match whatever `tests/readiness/local-error-log.mjs` expects (Phase 5).
