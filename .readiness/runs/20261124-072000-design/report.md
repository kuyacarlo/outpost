# Outpost readiness — design review run 20261124-072000-design

## Verdict
**Not ready** (computed by the rule in the skill: every T0 is UNRUN because no code exists yet).
This is expected before implementation. This run records **design coverage**: whether each check has a screen in the mockups,
so the coding agent builds the surface the probe will later exercise. Design coverage is not evidence of PASS.

No probes were executed. `runner.mjs` has nothing to run until the coding agent writes `tests/readiness/*` and a human promotes the drafts.

## Diff vs previous draft (2026-11-23)
- Added: T0-SEC-KERNEL, T0-SEC-OUTPUT, T0-AUTH-TOKENS (notebook-native product runs user code on a shared node), T1-NB-ORDER, T1-NB-FILES, T1-SITE-OG.
- Changed: T0-AUTH-ROLES claim (power controls were removed from the UI).
- Design surfaces added this run: Settings › API tokens, Error log, Delete data; kernel isolation row; og:image on site pages.

## Checks
| Tier | ID | Status | Design coverage | Where / note |
|---|---|---|---|---|
| 0 | T0-LEGAL-TOS | UNRUN | Covered | Terms page; footer link on every site page; pilot form |
| 0 | T0-LEGAL-PRIVACY | UNRUN | Draft | Privacy page has real structure; [RETENTION], [DPO NAME], [STORAGE LOCATION] still placeholders |
| 0 | T0-LEGAL-DELETE | UNRUN | Covered | Settings › Delete data (two-step confirm, lists snapshots and queued bundles purged) |
| 0 | T0-LEGAL-NEVERSYNC | UNRUN | Covered | Sync › Never synced panel; PII tag on raw tables |
| 0 | T0-AUTH-CORE | UNRUN | Covered | Login; Sign out in every app top bar |
| 0 | T0-AUTH-FIRSTRUN | UNRUN | Covered | Login › first-boot admin state; Welcome checklist |
| 0 | T0-AUTH-RESET | UNRUN | Covered | Login › reset by code; Settings › Users › Issue reset code |
| 0 | T0-AUTH-HASH | UNRUN | Code only | No UI surface |
| 0 | T0-AUTH-RATELIMIT | UNRUN | Covered | Login › locked-out state (15 min, or admin reset code) |
| 0 | T0-AUTH-SESSION | UNRUN | Covered | Settings › Your account: password change says other sessions sign out |
| 0 | T0-AUTH-ROLES | UNRUN | Covered | Settings › Users roles (admin / analyst / viewer) |
| 0 | T0-SH-INSTALL | UNRUN | Covered | Docs › Install; Install Outpost popover |
| 0 | T0-SH-UPGRADE | UNRUN | Covered | Settings › Updates (signed USB bundle) |
| 0 | T0-SH-OFFLINE | UNRUN | Gap | Mockups load Geist/Newsreader from Google Fonts: the build must self-host fonts |
| 0 | T0-SH-TELEMETRY | UNRUN | Draft | Privacy says none; [CONFIRM] placeholder |
| 0 | T0-SH-POWERLOSS | UNRUN | Code only | Settings › System shows UPS thresholds; behaviour is untestable in design |
| 0 | T0-SH-SYNCVERIFY | UNRUN | Covered | Sync history "verified"; bundles marked signed |
| 0 | T0-OPS-ERRORPAGES | UNRUN | Covered | Error 500 (no stack trace, export diagnostics); 404 |
| 0 | T0-OPS-SUPPORT | UNRUN | Covered | Settings › Support; Error 500; site footer contact |
| 0 | T0-OPS-SETTINGS | UNRUN | Covered | Settings › Your account (name + password) |
| 0 | T0-SEC-TRANSPORT | UNRUN | Code only | Open question: local CA vs HTTP on trusted LAN |
| 0 | T0-SEC-SECRETS | UNRUN | Code only | — |
| 0 | T0-OPS-BACKUP | UNRUN | Covered | Settings › Backups with restore test; "never · needs a test" in red until attested |
| 0 | T0-OPS-MONITOR | UNRUN | Covered | Settings › Error log (local, 30 days) |
| 1 | T1-ONBOARD-EMPTY | UNRUN | Covered | Welcome checklist + empty states |
| 1 | T1-A11Y-BASICS | UNRUN | Partial | 2.75rem targets, labels, aria on tabs/progress; contrast of text-subtle on cell fill needs a check in code |
| 1 | T1-SEC-DEPS | UNRUN | Code only | — |
| 1 | T1-DEV-APIKEYS | UNRUN | Covered | Settings › API tokens |
| 1 | T1-ADMIN-USERS | UNRUN | Covered | Settings › Users |
| 0 | T0-SEC-KERNEL | UNRUN | Covered | Settings › System: one container per user, no network; error log shows a kernel OOM restart |
| 0 | T0-SEC-OUTPUT | UNRUN | Code only | No HTML outputs in mockups; sandbox is a build requirement |
| 0 | T0-AUTH-TOKENS | UNRUN | Covered | Settings › API tokens (create shows once, revoke) |
| 1 | T1-NB-ORDER | UNRUN | Covered | Execution counts in every notebook; Pipelines shows "edited · not run" and stale cells |
| 1 | T1-NB-FILES | UNRUN | Covered | Every notebook/pipeline header shows a .py path on git main |
| 1 | T1-SITE-OG | UNRUN | Covered | og:image + twitter card on all site pages (og/outpost.png) |

## Design gaps to close before or during build
- **T0-LEGAL-PRIVACY**: Privacy page has real structure; [RETENTION], [DPO NAME], [STORAGE LOCATION] still placeholders
- ~~T0-AUTH-RATELIMIT~~: closed this run (Login › locked out)
- **T0-SH-OFFLINE**: Mockups load Geist/Newsreader from Google Fonts: the build must self-host fonts
- **T0-SH-TELEMETRY**: Privacy says none; [CONFIRM] placeholder

## Fix order once code exists
1. T0 `auto`: AUTH-CORE, AUTH-RESET, AUTH-RATELIMIT, AUTH-SESSION, AUTH-TOKENS, OPS-ERRORPAGES, OPS-MONITOR
2. T0 `ask`: LEGAL-TOS, LEGAL-PRIVACY, AUTH-HASH, SEC-TRANSPORT, SEC-OUTPUT, SH-TELEMETRY
3. T0 `never` (human only): LEGAL-DELETE, LEGAL-NEVERSYNC, SEC-KERNEL, SEC-SECRETS, SH-SYNCVERIFY, OPS-BACKUP

## Handoff
Next: coding agent runs the **compile** phase against the real repo (port probes, dry-run, fix any ERROR probes), then a human promotes
`project.yaml.draft` and `checks.yaml.draft`. Resume command:
`READINESS_PHASE=compile node $SKILL/scripts/runner.mjs .`
See `memory-proposals.md`.
