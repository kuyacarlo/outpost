# MVP Dispatch — lane index

**Purpose:** the MVP is executed as **lanes**, not phases. Each lane has a
self-contained handoff doc an agent can pick up cold. This file is the index:
lane → doc → wave → what it blocks.

## The contract (applies to every lane)

Full rules live in each lane doc's "Read first" + constraints. Non-negotiables
for every agent:

- Read `AGENTS.md` first. Hard rules: notebook-is-a-document UI, no eyebrows /
  brand names / invented claims / em dashes in copy, offline = zero outbound
  requests, tokens generated from `design/design-system/tokens.json`, sample
  data only in `packages/fixtures`, `[BRACKETS]` stay visible.
- Storage/sync/kernel/backup work MUST read `docs/mvp/data-scale.md` first.
- UI/copy work MUST read `docs/design-conformance-evals.md` and the canvas.
- Own your paths; if you need a change outside them, put it in your report.
- TDD where infra exists. pnpm only. Podman not Docker. Signed commits
  (`git commit -S -s`), one purpose each, never push.
- Verify before reporting done; end with a handoff report (changes, files,
  checks run, blockers, follow-ups).

## Lanes

| Lane | Doc | Wave | Blocks |
|---|---|---|---|
| Benchmark & backend decision | [handoffs/benchmark-scale.md](../handoffs/benchmark-scale.md) | 0 | everything (week-1 decision) |
| Auth & identity | [handoffs/auth-identity.md](../handoffs/auth-identity.md) | 1 | ops-settings, backend-core (user model), site login link |
| Offline-first console | [handoffs/offline-console.md](../handoffs/offline-console.md) | 2 | site-legal privacy facts, quality-gates SM-5 |
| Backend core | [handoffs/backend-core.md](../handoffs/backend-core.md) | 3a | transport-sync, ops-settings, quality-gates |
| Transport, sync & updates | [handoffs/transport-sync.md](../handoffs/transport-sync.md) | 3b | quality-gates (conditional on owner) |
| Site, legal & support | [handoffs/site-legal.md](../handoffs/site-legal.md) | 4 | quality-gates legal probes |
| Settings, admin & ops | [handoffs/ops-settings.md](../handoffs/ops-settings.md) | 5 | quality-gates ops probes |
| Quality gates | [handoffs/quality-gates.md](../handoffs/quality-gates.md) | 6 | MVP sign-off |

## Waves (what can run in parallel)

```
Wave 0: benchmark-scale (human-supervised bake-off; agents build the harness)
Wave 1: auth-identity  ─┐
Wave 2: offline-console ├─ all parallel after U0 tree-clean; auth API units
                        │   sequence inside the lane (shared apps/api/)
Wave 3a: backend-core  ← needs wave-0 decision + auth contract
Wave 3b: transport-sync ← needs backend-core storage layout + owner sync call
Wave 4: site-legal      ← parallel; privacy finalization waits on waves 2+3 facts
Wave 5: ops-settings    ← needs auth + backend-core
Wave 6: quality-gates   ← needs everything it verifies
```

Parallelism rule: two lanes may run simultaneously only if their "In scope"
paths don't overlap. Check each lane doc's scope before scheduling.

## Open owner decisions (agents proceed on the default if unanswered)

| Decision | Affects | Default |
|---|---|---|
| Clean the untracked tree (apps/api, backend, scripts, tests, docs) | wave 0 start | do it first, always |
| Sync in MVP? | transport-sync lane, T0-SH-SYNCVERIFY/NEVERSYNC/UPGRADE | post-MVP |
| Per-user kernel isolation vs shared-trust? | backend-core U-kernel, T0-SEC-KERNEL | keep check; document risk if deferred |
| Deletion semantics: crypto-shred vs refcount GC | backend-core | decide in-lane, record in commit |
| Absolute SCALE thresholds | benchmark pass lines | "no worse than baseline" |

## Reporting

Each lane ends with a handoff report appended to its doc (or returned to the
orchestrator): changes, files touched, checks run, blockers, follow-ups.
The orchestrator merges reports — agents never merge each other's work.
