# Outpost — Coordination Reference (capture/INBOX.md)

*Generated from `docs/handoffs/` lane handoff files. Keep this file updated when lanes complete or update their handoffs.


## Lane Handoff Summaries

### auth-identity.md — Auth & Identity (Phase 1)
**Mission:** Local accounts that work fully offline — login, first-run admin, password reset, roles, sessions, API tokens. Blocks every user-facing lane.

**Status:** In progress — probe tests written for all 8 T0 checks (T0-AUTH-CORE, FIRSTRUN, RESET, HASH, RATELIMIT, SESSION, ROLES, TOKENS). API server (`apps/api/server.mjs`) has auth endpoints implemented. Probe tests in `tests/readiness/` need runtime verification.

### backend-core.md — Backend Core — Execution, Storage, Isolation (Phase 3a)
**Mission:** Make the console talk to a real backend that survives tens of GB on weak hardware. Storage layout decisions happen here.

**Status:** Not started — no backend integration yet. Depends on benchmark-scale lane decision.

### benchmark-scale.md — Benchmark & Backend Decision (Phase 0)
**Mission:** Turn "tens of GB" into measured numbers and pick the storage backend on evidence. Everything else waits on this.

**Status:** Not started — no harness, no corpus data, no backend decision.

### offline-console.md — Offline-First Console (Phase 2)
**Mission:** Zero outbound requests. Console and site must be fully functional with all egress blocked — offline is a feature, not a fallback.

**Status:** Not started — key gap: mockups load Google Fonts (must self-host). Probe tests not yet written.

### ops-settings.md — Settings, Admin & Ops (Phase 5)
**Mission:** The node is operable by its owner — account settings, user admin, local error visibility, and a backup/restore story that survives tens of GB.

**Status:** Not started — depends on auth-identity and backend-core completion.

### quality-gates.md — Quality Gates — Probes, Design Evals, Install Proof (Phase 6)
**Mission:** Prove the MVP. This lane writes the tests that decide whether anything ships — probes, design-conformance harness, clean-VM install, audits.

**Status:** Not started — depends on all prior lanes.

### site-legal.md — Site, Legal & Support (Phase 4)
**Mission:** The public face — legal pages that are real, support that works offline, error pages that don't leak stack traces.

**Status:** In progress — legal copy written for terms and privacy pages; 500 error page created; footer contact updated; PilotForm terms link added; React error boundary installed. Remaining: readiness probes, CV-12 verification. Constraints: no product names in body copy, no slogans, no em dashes, no invented claims.

### transport-sync.md — Transport, Sync & Updates (Phase 3b)
**Mission:** Move data and code between nodes safely at tens-of-GB scale, and serve everything over proper transport. Only runs if the owner keeps sync in MVP scope.

**Status:** Not started — depends on backend-core storage layout and auth-identity token scheme.

## Coordination Guidelines

- **Read first:** Each agent should read the relevant handoff file(s) before starting work on a lane.
- **Report back:** When a lane completes its work, add a summary to the relevant handoff file and update `capture/INBOX.md`.
- **Reference purpose:** This file serves as a quick-reference guide for agents joining a lane or checking lane status without reading full handoff documents.
- **Update cadence:** Update `capture/INBOX.md` whenever a handoff file is updated or a lane completes its work.
- **Related directories:** `.readiness/` contains draft probes and harness config; `docs/handoffs/` contains detailed per-lane instructions.