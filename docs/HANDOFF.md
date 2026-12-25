# Outpost: Build Handoff (for the coding agent)

Version 2026-11-24. This file supersedes the "Outpost — Build Handoff" doc from 2026-11-18 (that one describes an older dark/sidebar/block-card design).

## What you're building

The Outpost marketing site and the front end of the node console, exactly as drawn in `design/canvas/`, wired to mock data. No real backend in this pass: stub it behind a mock API so the backend can slot in later.

**Product in one line:** self-hosted notebooks that run as pipelines. SQL and Python in cells, output under every cell, the same notebook scheduled as a tested pipeline, plain files in git, versioned tables, on the user's own hardware. Works without a network, which is a feature, not the pitch.

**Working name:** "Outpost" is not trademark-checked. Keep it in one constant.

## What's in this zip

| Path | What it is | How to use it |
|---|---|---|
| `mockups/*.png` | Every artboard rendered at its design width, plus extra states (hero per role, a cell running, login locked out) | Visual reference. Compare your build side by side |
| `design/canvas/*.dc.html` | The source of every artboard: plain HTML, inline styles, `{{ }}` holes, a small `class Component` script for state | Read for exact spacing, copy and behaviour. Don't ship these files: they're mockups |
| `design/canvas/canvas.json` | Board index: names, pages (site / app / brand), sizes | Route list |
| `design/canvas/og/outpost.png` | 1200×630 Open Graph image | Ship as-is under `/og/outpost.png` |
| `design/previews/*.html` | Static renders of each artboard (holes filled, no script) | Open in a browser to inspect with devtools |
| `design/design-system/tokens.json` | Colors (dark + light), type, spacing, radii | Generate CSS variables from it. Never hand-copy hex |
| `design/design-system/README.md` | Brand rules, the notebook pattern, logo SVG, UI patterns | Read before writing any component |
| `readiness/.readiness/` | Launch-readiness spec drafts + this round's design-coverage report | See "Launch readiness" below |
| `docs/taste-skill-addendum.md` | Taste rules learned this round, for the design-taste skill agent | Hand to that agent along with its existing doc |

Live versions: design canvas https://claude.ai/artifact/4Vmon4FqdhBa1tXVVXSdfN · design system https://claude.ai/artifact/4Fxgq1sh84eLPECVqKKHiM · taste skill doc https://claude.ai/artifact/NwzDamSQB6yrGQzDKrR8kC

**Precedence:** the design system wins on values (color, type, spacing, radii); the canvas wins on layout and copy. Placeholders in `[BRACKETS]` stay visible as brackets. Never fill them with plausible fakes. Sample data (plot IDs, yields) belongs in fixtures, not components.

## Brand and tokens

Dark is the default theme; light mirrors every token. CSS variables named after tokens (`--bg`, `--cell`, `--accent`…), switched by `[data-theme]` on `<html>`.

| Token | Dark | Use |
|---|---|---|
| bg | #141310 | Page and app ground |
| surface | #1F1D19 | Page bands, settings panels |
| surface-raised | #1A1915 | Hero notebook frame, inputs |
| cell | #24221D | Code cell fill (only) |
| border / border-strong | #33302A / #4A463E | Hairlines / control borders |
| text / text-muted / text-subtle | #EDE8DF / #A9A296 / #8C857A | Primary / body / mono labels, counts |
| accent / accent-ink | #F08A3C / #141310 | Primary action, links, focus, running-cell bar / text on accent |
| success / info / danger | #6CC48A / #7AA7F0 / #F07A6B | ✓ states + strings / chart bars + functions / ✕ states |

**Type:** Newsreader (serif, 500) for headlines, notebook titles and markdown-cell headings; Geist for UI and body; Geist Mono for code, counts, data. **Self-host all three** (Fontsource): the mockups load Google Fonts only for preview, and the console must make zero external requests.

**Logo:** the Signal mark as an inline SVG component (`size`, `theme` props), never a raster with baked colors. SVG in the design-system README.

## The notebook pattern (build this first, it's the product)

Pipelines, Notebooks and the landing hero all use it. It is a document, not an IDE: **no file tree, no tab strip, no line-number gutter.** The owner rejected an editor that "looks like VS Code".

- Row = 4rem mono gutter with the execution count (`[3]`, `[*]` running, `[ ]` never run) + the cell column.
- Code cell: `cell` fill, `radius-sm`, mono label line (`sql · block clean_survey`, optional state at right), code below. CodeMirror 6, line numbers off.
- Output: directly under its cell on the page ground, no box. Tables with hairline rows, bar charts in `info`, or a one-line result with ✓. Space is reserved, so running never shifts layout.
- Markdown cell: serif heading + muted body, rendered (edit on double-click).
- Selected/running cell: 0.1875rem `accent` bar on the left edge.
- A pipeline is a notebook whose SQL/Python cells are blocks with `@test` annotations. Lineage is derived from `ref()` calls.

## Pages and screens

16 artboards: 6 site, 9 console, 1 brand.

| Route | Artboard | Must handle |
|---|---|---|
| `/` | Main | **Hero** is a live demo: role switcher (analyst / engineer / scientist), each with its own notebook *and* its own side panel (analyst: table schema + export status; engineer: lineage that turns green as cells finish; scientist: experiment runs, run 7 appears when logged). Cells run one by one (`[*]` → number, output fades in), ~1.1s per step, holds, then cycles to the next role. Clicking a role plays it once and stays. Run all replays. Pause demo. Reduced motion → finished state, no animation. Then: standards strip, platform live view (4 steps left, demo right, progress rail, auto-advance, Pause), code tabs, "Runs without a reliable network" features, deployment options, FAQ, pilot form with confirmation. "Install Outpost" opens a popover with the command and Copy |
| `/docs/*` | Docs | Filter narrows the sidebar ("No pages match"); MDX. The canvas draws one article (install); sidebar items are the IA, each a real MDX page |
| `/pilot` | Pilot | Required fields; success replaces the form at the same height |
| `/privacy`, `/terms` | Privacy, Terms | Drafts with `[PLACEHOLDERS]` for legal text; linked from every footer |
| 404 | NotFound | Links back to Platform / Docs / Pilot |
| `/overview` | Overview | 24h run timeline (marks link to the run), needs attention with links, recent runs, table freshness (stacked rows) |
| `/pipelines/:id` | Console | Notebook pattern + right column: lineage rail and "Ask about this pipeline" (answers on submit). Run pipeline → Running… → result. Stale and edited-not-run cell states |
| `/tables/:ns/:table` | Tables | Catalog tree, Schema / Preview / Snapshots / Lineage tabs in a fixed-height panel, Query in notebook, Export |
| `/notebooks/:id` | Notebooks | List + notebook pattern. Run all → counters `[*]`, kernel busy → numbers increment |
| `/sync` | Sync | Hub / bucket / USB cards, queue, history, never-synced list, Retry, Export to USB |
| `/settings/:section` | Settings | Account (password change signs out other sessions), Users (roles, enable/disable, reset code, add), Modules (toggles update RAM estimate), System (incl. per-user kernel containers), Backups (back up, test restore), Updates (signed USB bundle), Support (diagnostics), **API tokens** (create shows once, revoke), **Error log** (local, 30 days), **Delete data** (two-step confirm, purges snapshots and queued bundles) |
| `/login` | Login | Sign in, reset by code, first-boot admin, **locked out** (too many attempts) |
| `/welcome` | Welcome | First-run checklist + empty states |
| 500 | Error500 | No stack trace; export diagnostics; back to Overview |

Not drawn but required: loading / empty / error states for every console panel; light theme on every route; 390px-wide layouts (tables scroll in their own box, the right column stacks under the notebook).

## Stack and repo

| Part | Pick |
|---|---|
| Site | Astro + MDX |
| Console | React + TypeScript + Vite, TanStack Router + Query |
| Cells | CodeMirror 6 (one instance per cell, lazy) |
| Lineage | Hand-built vertical rail; React Flow + ELK only for a future full graph view |
| Data grid | Glide Data Grid fed by Arrow IPC for large previews; plain table for small outputs |
| Cell output sandbox | Rich HTML/JS outputs render in a sandboxed `iframe` (no same-origin) |
| Mock API | MSW with JSON fixtures shaped like the future FastAPI responses |
| Styling | CSS variables generated from `tokens.json` + CSS modules |
| Tests | Vitest + Testing Library; Playwright for routes |

```text
outpost/
  apps/site/        # Astro: /, /docs/*, /pilot, /privacy, /terms, 404
  apps/console/     # React: /overview … /settings, /login, /welcome, 500
  packages/tokens/  # tokens.json -> tokens.css (dark + light) + tokens.ts
  packages/ui/      # shared components, logo
  packages/fixtures/
  pnpm-workspace.yaml
```

House rules: pnpm only, Podman (not Docker), signed commits, one purpose per commit, `feat/` `fix/` `chore/` branches. State assumptions before building. Fonts, icons and every asset bundled locally.

## Shared components (`packages/ui`)

Logo · Button (primary / secondary / ghost / danger; loading; min 2.75rem tall, min-width so result labels don't shift) · TopBar (logo, node, tabs, user) · Cell (kind, label, state, count, selected/running, output slot) · MarkdownCell · CellOutput (table / bars / result line) · NotebookHeader (path, kernel status, run button) · LineageRail (nodes with pending / running / done / stale / failed) · RunTimeline · Panel (title, actions, body; loading/empty/error slots) · DataTable · Tag (tone + glyph) · ModuleToggle · RoleSwitcher · DemoPlayer (step timer, pause, reduced-motion) · InstallPopover · ConfirmButton (two-step destructive).

Syntax colors: keywords `text` 500, functions `info`, strings and refs `success`, comments `text-subtle`.

## Rules and hard don'ts

From the owner's direct feedback. Breaking any of them fails review.

- **No eyebrow or kicker labels** above headings. No "01" numbers, pill badges or section labels.
- **No brand or product names in public copy.** Categories only. Languages, formats and protocols are fine (SQL, Python, R, Parquet, CSV, GeoPackage, S3, Git).
- **No invented proof**: no logos, testimonials, usage numbers.
- **No slogan copy.** Headlines name the thing; subheads are one specific sentence; no "not X, Y", no triplets, no em dashes.
- **No code or commands under a CTA.** The install command lives in the popover.
- **No decorative effects**: gradients, glass, glows, shadows, dot grids, emoji.
- **Not an IDE and not a block-card pipeline tool.** No file tree, tab strip or line numbers in notebooks; no stacked colored block cards.
- **No machine vitals in the chrome** (power, link, storage). They live in Settings › System and the Sync screen.
- **Not light-only, not blinding.** Dark warm default; light theme is opt-in.
- **One accent meaning**: primary action, links, focus, running/selected cell bar.
- **Every visible control works, nothing shifts layout.** Fixed-height panels where content swaps; reserved output space.
- **Demos are live**: if it's on the landing page it moves on its own and can be paused.
- **No px.** rem/em/%/ch/vw; hairlines 0.0625rem; `clamp()` for big headlines.
- **Type floor 1rem for now** (owner's rules say 1.5rem, pending): one token.
- **States never rely on color alone.**
- **Offline:** zero runtime calls to CDNs, font services, analytics or LLM APIs from the console.
- **Accessibility:** real buttons/links/labels, 4.5:1 text, `accent` focus rings, 2.75rem targets, no skipped heading levels, `prefers-reduced-motion`.

## Build order

1. `packages/tokens` + a test that fails on hand-written hex in app code.
2. `packages/ui`, starting with Cell / CellOutput / MarkdownCell / NotebookHeader / LineageRail; each with a test and a light + dark story.
3. Console shell (TopBar, routing, MSW fixtures, login + first-run).
4. Screens: Pipelines, Notebooks, Overview, Tables, Sync, Settings, Welcome, 500.
5. Site: landing (hero DemoPlayer first), docs, pilot, privacy, terms, 404.
6. Phone width, light theme, accessibility, offline pass.

**Done when:**
- [ ] Every route matches its mockup at 1440px side by side
- [ ] Every route works at 390px with no horizontal page scroll
- [ ] Both themes pass 4.5:1 for text
- [ ] Site and console run with the network fully disconnected
- [ ] Built HTML has no eyebrow labels, brand names, logos or invented numbers
- [ ] Every console panel has loading, empty and error states
- [ ] Every control works from the keyboard with no layout shift
- [ ] `pnpm test` and the Playwright suite pass
- [ ] Readiness audit returns "Ship with known gaps" or better

## Launch readiness

`readiness/.readiness/` holds the drafts (`project.yaml.draft`, `checks.yaml.draft`: 27 launch-blocking T0 + 8 T1 checks, self-hosted variant) and `harness.yaml`. Copy into the repo's `.readiness/`, write each probe under `tests/readiness/` as you build the feature it covers, dry-run with `READINESS_PHASE=compile node $SKILL/scripts/runner.mjs .`, fix any probe that ends ERROR, then the owner promotes the drafts.

This round's report (`runs/20261124-072000-design/report.md`) is a **design-coverage** pass, not an audit: no code exists, so every check is UNRUN and the verdict is "Not ready" by rule. Every T0 check now has a screen except the code-only ones. Open design items:

- **T0-LEGAL-PRIVACY / T0-SH-TELEMETRY:** privacy page placeholders ([RETENTION], [DPO NAME], [CONFIRM] no telemetry) need the owner's answers.
- **T0-SH-OFFLINE:** self-host fonts (the mockups use Google Fonts).

New this round, because the product runs user code on a shared node: **T0-SEC-KERNEL** (one container per user kernel, no network, memory cap), **T0-SEC-OUTPUT** (sandboxed rich outputs), **T0-AUTH-TOKENS** (hashed, scoped, revocable API tokens), **T1-NB-ORDER** (scheduled runs execute top to bottom in a fresh kernel; out-of-order notebooks are flagged), **T1-NB-FILES** (plain .py/.sql, outputs stored separately).

## Open questions for the owner

Ask once; record the answers in `.readiness/project.yaml`.

- [ ] Local accounts only, or campus identity provider when online?
- [ ] Login lockout policy (attempts, duration). The mockup says 15 minutes
- [x] Server license: MIT (decided 2026-12-25)
- [ ] Telemetry: none, ever?
- [ ] Backup target: second disk, USB, or hub only?
- [ ] HTTPS on an offline LAN: ship a local CA, or plain HTTP?
- [ ] Where are pilot-form submissions stored?
- [ ] Type floor: 1rem (current) or 1.5rem?
- [ ] Notebook file format: plain `.py` with cell markers (assumed) or something else?
