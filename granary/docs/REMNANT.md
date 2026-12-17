# Granary — remnant (state handoff)

Append-only working log for agents/humans inheriting this repo mid-stream.
The "what is true right now" doc. DECISIONS.md holds *why*; this holds *what
state we left things in*.

## Session 2026-08-14 — scaffold + assessment + issues

### Done
- Forgejo remote created (private): `kuya-carlo/granary`. `main` pushed.
- Docs: PRD, architecture, DECISIONS (10 entries + failures), E2E-ASSESSMENT.
- Backend core: CAS store, dataset versioning + diffs, job fabric, postgres
  stores, migrations, HTTP API. All tests green (`go build/vet/test`).
- OTel added to PRD §3.5 + architecture + DECISIONS (planned, not built).
- E2E assessment written; 11 issues filed on Forgejo (#2–#12), one probe #1
  closed. Labels: priority/p0–p3, backend, frontend, infra, feature.

### State snapshot
```
main @ 87e5cc7 (pushed)  — backend scaffold + docs
frontend @ (new branch)  — SvelteKit scaffold in progress (see below)
```
Coverage: cas 79%, dataset 74%, jobs 75%, api 65%, cmd/api 0%.

### Known traps (read before touching)
- **`[]byte` in JSON DTO = base64.** Dataset uploads use `map[string]string`
  (raw text). Do not switch to `[]byte` without intent. (DECISIONS entry)
- **Job claim must stay atomic**: single `UPDATE ... WHERE status='pending'
  RETURNING`. Never read-then-write. (architecture failure-modes)
- **Strict job transitions**: pending → claimed → running → terminal. Report
  before running is rejected. (jobs tests enforce this)
- **`.env` hygiene**: `.env*` ignored, `!.env.example` kept. (kaoru near-miss)
- **Anubis proxy** fronts Forgejo; runner/CI must use internal
  `http://git_server:3000` or conn-reset. (STACK quirk)

### Issues priority order (build order from E2E §4)
#2 compose/health → #3 CI → #4 pg integration test → #6 runner →
#5 lineage → #12 frontend → #7 jupyter → #8 notebook commits → #9 pipelines →
#10 auth → #11 otel

### Next concrete steps
1. Finish the frontend branch (SvelteKit scaffold) and PR onto main (#12).
2. Then P0: compose stack + healthz (#2) — makes the repo runnable end-to-end.
3. Then Forgejo CI (#3).
