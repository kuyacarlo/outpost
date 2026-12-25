# Outpost — MVP Handoff Plan

**Version:** 2.0 — 2026-12-18 (restructured; supersedes v1.0)
**Phase:** Prototype → MVP
**Owner:** kuyacarlo
**Branch:** `feat/scaffold` (up to date with `origin/feat/scaffold`)

This file is the index. Per-phase task detail lives in `docs/mvp/`. Scale and
durability constraints for the tens-of-GB target live in `docs/mvp/data-scale.md`.

---

## 1. Current State

### Committed
- Monorepo: `apps/console` (React/Vite), `apps/site` (Astro), `packages/{tokens,ui,fixtures}`
- Go backends merged: `granary/` (CAS blob store, dataset versioning, Postgres), `mage-databricks/` (gateway + Python worker)
- Console boot flow: `realBackendAvailable()` in `apps/console/src/main.tsx` probes `/api/healthz`, falls back to MSW mocks
- `packages/tokens` generates `tokens.css`/`tokens.ts` from `design/design-system/tokens.json` (the source of truth — there is no `tokens.json` inside `packages/tokens`)
- Site pages: index, pilot, privacy, terms, 404 (Astro)
- MIT license (relicensed from Apache-2.0 on 2026-12-25)
- `scripts/check-offline.mjs` — scans built `dist/` output for CDN/font/analytics/LLM hosts

### Uncommitted (untracked or modified — commit or discard before planning around them)
- `apps/api/` — local API + static host. **Node built-ins only** (`node:http`, `node:sqlite`), NOT Express. Serves fixtures-backed mock API. Untracked.
- `backend/` — "offline-pipeline", a third Go backend (single binary, SQLite, no container runtime). **Untracked**, and not covered by the original handoff at all.
- Also untracked: `scripts/`, `tests/`, `docs/API.md`, `docs/KPIS.md`, root `HANDOFF.md`, and this file.
- Modified, uncommitted: `apps/console/src/main.tsx`, `apps/console/src/routes/PipelineDetail.tsx`, `package.json`, `pnpm-lock.yaml` (health-check boot flow + pipeline run posting; `playwright-core@1.58.2` added)

### Not started
- Auth (no login, accounts, or hashing anywhere)
- `tests/readiness/` probes (the T0/T1 gate below) — `tests/` currently holds only `api.test.mjs` and `e2e/run.mjs`
- Offline-first audit of console/site source (external requests may remain)
- Backend API surfaces consumable by the console

### Watch out
- Root `HANDOFF.cluster-legacy.md` (renamed from `HANDOFF.md`) describes a **different project** (cluster orchestration, Cobra/Viper). The real spec is `docs/HANDOFF.md`. Do not follow the legacy file.
- `apps/api` uses `node:sqlite`, requiring Node ≥ 22.5; root `engines` was bumped to `>=22.5` to match.
- `docs/API.md` and `docs/KPIS.md` exist but are untracked drafts; review against the three merged backends before treating as spec.

---

## 2. MVP Definition

**MVP = every applicable T0 check in `.readiness/checks.yaml.draft` passes +
core console functionality + self-hosted offline operation at target scale**
(see `docs/mvp/data-scale.md`).

**Deployment profile (one sentence):** one node, one lab, 1–10 users, shared
trust, weakest realistic hardware (target: 4 cores / 8 GB RAM, spinning disk
tolerated). Checks that only make sense for fleets, multi-tenant isolation,
or a sync hub are marked **post-MVP** below rather than treated as equal-weight.

**Scale is a gate, not a wish.** SCALE-1..7 in `docs/mvp/data-scale.md` are
DoD items with measured baselines — no owner waiver. If a target can't be hit,
the doc records what was hit instead.

Tables below are generated from `checks.yaml.draft` — 27 T0, 8 T1. Checks carry
`applies_if` conditions (`self_hosted`, `has_teams`, `offline_first`,
`dev_audience`); "all T0" means all that apply to this deployment. Do not edit
the draft registry outside the harness `audit`/`fix` phases.

### T0 — required for MVP

| Check | Area | Claim | Applies if |
|---|---|---|---|
| T0-LEGAL-TOS | legal | Terms linked from site footer and pilot form | always |
| T0-LEGAL-PRIVACY | legal | Privacy notice with real content (RA 10173) | always |
| T0-LEGAL-DELETE | legal | Deleting user/dataset purges PII from tables, snapshots, sync queue, unsent USB bundles | always |
| T0-LEGAL-NEVERSYNC | legal | never-sync datasets never appear in sync bundles or hub writes | always |
| T0-AUTH-CORE | auth | Login/logout work; session dead after logout | always |
| T0-AUTH-FIRSTRUN | auth | No default credentials; first boot forces admin creation | self_hosted |
| T0-AUTH-RESET | auth | Offline password reset via admin-issued expiring single-use codes | always |
| T0-AUTH-HASH | auth | Passwords stored as argon2id/bcrypt/scrypt hashes | always |
| T0-AUTH-RATELIMIT | auth | Login/reset return 429 after N failures | always |
| T0-AUTH-SESSION | auth | Password change/disable kills other sessions | always |
| T0-AUTH-ROLES | auth | Non-admins get 403 on modules, updates, users, tokens, deletion, data policies | has_teams |
| T0-AUTH-TOKENS | auth | API tokens hashed, shown once, scoped, die on revoke | dev_audience |
| T0-SH-INSTALL | selfhosted | Documented offline install works on clean VM, networking disabled | self_hosted |
| T0-SH-UPGRADE | selfhosted | USB update bundle upgrades previous tag, data intact, rejects unsigned | self_hosted |
| T0-SH-OFFLINE | selfhosted | Zero CDN/font/analytics/LLM requests with all egress blocked; every screen works | offline_first |
| T0-SH-TELEMETRY | selfhosted | Telemetry off by default, disclosed in docs + privacy notice | self_hosted |
| T0-SH-POWERLOSS | selfhosted | Power loss mid-run/mid-sync leaves tables, catalog, queue consistent | offline_first |
| T0-SH-SYNCVERIFY | selfhosted | Sync bundles signed; hub rejects tampered/replayed; resume without duplicates | always |
| T0-SEC-TRANSPORT | security | Site HTTPS+HSTS; console HTTPS with node's local CA on LAN | always |
| T0-SEC-SECRETS | security | No secrets committed; signing keys never in repo (gitleaks) | always |
| T0-SEC-KERNEL | security | Per-user kernel container: no network, no cross-user access, memory cap | has_teams |
| T0-SEC-OUTPUT | security | HTML/JS cell outputs render in sandboxed iframe, no origin/cookie/token access | always |
| T0-OPS-ERRORPAGES | ops | Custom 404/500 on site and console; no stack traces in prod | always |
| T0-OPS-SUPPORT | ops | Support channel on site + console; offline shows contact + exportable diagnostics | always |
| T0-OPS-SETTINGS | ops | Users can change display name AND password | always |
| T0-OPS-BACKUP | ops | Backups exist AND restore onto fresh hardware tested (manual attestation) | always |
| T0-OPS-MONITOR | ops | Errors captured to local log admin can view/export | always |

### T1 — polish, after T0 green

| Check | Area | Claim |
|---|---|---|
| T1-ONBOARD-EMPTY | product | First-run path + meaningful empty states on every console screen |
| T1-A11Y-BASICS | a11y | axe-core: no serious violations on site and console routes |
| T1-SEC-DEPS | security | pnpm audit + pip-audit: no high/critical issues |
| T1-DEV-APIKEYS | dev | API tokens for CLI/MCP: create, scope, revoke |
| T1-ADMIN-USERS | admin | Admin can add, disable, reset users |
| T1-NB-ORDER | product | Scheduled runs execute top-to-bottom in fresh kernel; out-of-order notebooks flagged |
| T1-NB-FILES | product | Notebooks/pipelines save as plain .py/.sql; outputs stored separately |
| T1-SITE-OG | site | Every public page has title, description, 1200×630 og:image |

### SCALE — measured benchmarks (baselines set by Phase 0, then regression budgets)

| ID | What | Measure |
|---|---|---|
| SCALE-1 | Ingest a 20 GB dataset (then 50 GB) | wall time, peak RAM, peak disk |
| SCALE-2 | Query/preview it from the console | time to first rows, RAM |
| SCALE-3 | Run a real pipeline over it on the weakest target box | completes, no OOM |
| SCALE-4 | New dataset version after a small change | extra disk used (dedup works) |
| SCALE-5 | Backup, restore onto fresh VM | total time, byte-for-byte verify |
| SCALE-6 | Build sync/update bundle, interrupt, resume | no duplicates, no rework |
| SCALE-7 | Hard power-off mid-ingest | tables, catalog, queue consistent on reboot |

Suggested corpus: multi-year NYC taxi parquet or OSM extract + synthetic rows.
Run once on SATA SSD and once on HDD. Phase 0 writes the baseline; pass lines
become "no worse than baseline" unless the owner sets absolute numbers.

### Post-MVP (explicitly out of scope for this gate)

Pending owner decision (see §5): signed USB update bundles (T0-SH-UPGRADE),
sync hub round-trips (T0-SH-SYNCVERIFY, T0-LEGAL-NEVERSYNC), per-user kernel
containers (T0-SEC-KERNEL) if the deployment profile stays shared-trust.
If sync ships in MVP it gets its own phase — it is the biggest build here.

---

## 3. Phases

Each phase has its own handoff doc under `docs/mvp/` with tasks, deliverables,
and the check IDs it discharges. Order is dependency-driven: auth blocks
everything user-facing; offline blocks the self-hosted claim; backend wiring
blocks execution and sync.

| Phase | Doc | Theme | Weeks |
|---|---|---|---|
| 0 | [docs/mvp/phase-0-benchmark.md](docs/mvp/phase-0-benchmark.md) | Benchmark harness, baseline numbers, backend bake-off — **decision date: end of week 1** | 0–1 |
| 1 | [docs/mvp/phase-1-auth.md](docs/mvp/phase-1-auth.md) | Local accounts, sessions, roles, API tokens | 1–2 |
| 2 | [docs/mvp/phase-2-offline.md](docs/mvp/phase-2-offline.md) | Zero egress: fonts, assets, telemetry, MSW coverage | 2–3 |
| 3 | [docs/mvp/phase-3-backend.md](docs/mvp/phase-3-backend.md) | Wire console to real backends; kernels, sync, transport | 3–5 |
| 4 | [docs/mvp/phase-4-site-legal.md](docs/mvp/phase-4-site-legal.md) | Legal pages, support, error pages, og:image | 4–5 |
| 5 | [docs/mvp/phase-5-ops.md](docs/mvp/phase-5-ops.md) | Settings, admin users, error log, backup/restore | 5–6 |
| 6 | [docs/mvp/phase-6-polish.md](docs/mvp/phase-6-polish.md) | Audits, a11y, empty states, clean-VM install proof | 6–7 |

Scale constraints from `docs/mvp/data-scale.md` apply inside phases 3 and 5
primarily (storage layout, sync bundle size, backup/restore at tens of GB).

**Dispatch:** the MVP runs as lanes. Each lane has a self-contained handoff an
agent can pick up cold in [docs/handoffs/](docs/handoffs/); the lane index,
waves, and open owner decisions are in [docs/mvp/dispatch.md](docs/mvp/dispatch.md).

---

## 4. Definition of Done (MVP)

1. All applicable T0 probes in `tests/readiness/` pass (probes don't exist yet — writing them is part of the work)
2. Console boots with or without a backend; `/api/healthz` selects real vs MSW correctly
3. With all outbound network blocked: console loads, every screen works, zero external requests (`scripts/check-offline.mjs` clean on built output)
4. Auth works end-to-end: login/logout, first-run admin, offline reset codes, argon2id hashing, rate limits, roles, session revocation, scoped API tokens
5. Backend APIs functional: health, pipeline run, notebook execution, signed sync bundles
6. Site legal pages live: terms, RA 10173 privacy notice, og:image on all public pages
7. `gitleaks detect` clean; no signing keys in repo
8. Custom 404/500 on site and console; no stack traces in production
9. Display-name and password change flows work
10. Documented offline install verified on a clean VM with networking disabled
11. SCALE-1..7 baselines recorded in Phase 0 and re-verified at the end; results documented (no waiver — record what was achieved)

**Exit criteria:** a human promotes `.readiness/project.yaml.draft` from DRAFT and all applicable T0 probes return passing.

---

## 5. Risks & Assumptions

### Risks
- **Scale is the product.** Everything else is hygiene around "tens of GB on weak hardware". The collisions are real: kernel memory caps vs. out-of-core data, PII deletion vs. dedup/CAS, FAT32's 4 GiB file limit vs. USB bundles, HDDs vs. millions of tiny CAS blobs, power loss vs. large writes. All captured in `docs/mvp/data-scale.md` — decide deletion semantics (crypto-shred vs refcount GC) **before** writing storage code.
- **Three backends, unclear winner.** `granary`, `mage-databricks`, and `backend/` (offline-pipeline) have different ceilings and ops burdens. Phase 0 runs a time-boxed bake-off on SCALE-1/4/5 and picks on measured numbers — decision due end of week 1.
- **Auth is the long pole.** Offline reset codes, session revocation, and role enforcement touch every API surface.
- **Kernel isolation (T0-SEC-KERNEL)** requires per-user containers with no network — Podman is available per AGENTS.md, but the mage-databricks runner and `backend/` engine both need review for isolation fitness.
- **Node version floor.** `node:sqlite` requires Node ≥ 22.5; `engines` now reflects that. Old lab machines must meet it or `apps/api` needs a fallback store.

### Assumptions
- **Positioning:** Databricks-shaped product (notebooks + scheduled pipelines + versioned tables) but offline and lean — single binary, embedded compute, no control plane. From Mage we take the DAG and batch-mode sanity checks; from Jupyter we take the cell/document UX but NOT the model: plain `.py`/`.sql` files with outputs stored separately, top-to-bottom fresh-kernel runs — committable to git without `.ipynb` churn or hidden session state.
- Owner (`kuyacarlo`) provides legal text for terms/privacy.
- "Offline" = zero outbound requests; loopback/LAN backend calls are fine.
- Target scale is tens of GB per node with minimal storage overhead — dedup/CAS and incremental sync are requirements, not options.
- MIT license chosen by owner (2026-12-25; previously Apache-2.0) for the PH research/SUC/field deployments target.

---

## 6. Quick-Start

```bash
pnpm install
pnpm --filter @outpost/tokens build   # regenerates tokens.css/ts from design/design-system/tokens.json
pnpm dev:console                      # MSW mocks when no backend answers /api/healthz
pnpm dev:site
pnpm build                            # then: node scripts/check-offline.mjs
pnpm test                             # workspace tests; readiness probes land in tests/readiness/
```

---

## 7. Handoff Notes

- Active branch `feat/scaffold`. Commit or discard the uncommitted files listed in §1 before starting phase work.
- `git profile use <name>` before commits; signed commits (`-S -s`); never push unless the owner asks.
- `.readiness/*.draft` files are the authoritative MVP gate. Don't hand-edit them outside harness audit/fix phases; SCALE-* checks get added to the registry at promotion time.
- Design source of truth: `design/design-system/tokens.json` + `design/canvas/*.dc.html`. Generated tokens must stay in sync. Design-conformance evals live in `docs/design-conformance-evals.md`.
- Root `HANDOFF.cluster-legacy.md` is a stale artifact from a different project — ignore it.
