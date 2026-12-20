# Design-Conformance Evals — Outpost

**Status:** spec, harness not yet built (lands in Phase 6, `tests/design/`)
**Scope:** does the console and site match `design/design-system/tokens.json`
and `design/canvas/*.dc.html`, plus the project's own design rules.

Baselines come from the **canvas**, never the app. Thresholds marked
*(baseline)* are set from the first measured run, then become regression budgets.

## Harness (build once, reuse for every eval below)

- Location: `tests/design/`. Use `playwright-core` (already in the lockfile) plus `pixelmatch` + `pngjs`.
- Render **canvases** from `design/canvas/*.dc.html` and the **app** (real routes, fixtures from `packages/fixtures`) under identical conditions: frozen clock, animations off, local fonts only, network blocked, fixed viewports **360 / 768 / 1280 / 1920**, light and dark if the tokens define both.
- Dynamic regions (timestamps, IDs, avatars) are masked by an explicit per-screen list in `tests/design/manifest.json`. Every deviation needs a written reason.
- Diffs are written to `tests/design/__diff__/` and uploaded by CI. Runs offline.
- Run on Chromium, Firefox ESR and WebKit. Lab PCs often run old browsers, so also write down the minimum browser you support.

## DT: Tokens and the pipeline

| ID | Eval | Method | Pass |
|---|---|---|---|
| DT-1 | tokens.json is valid | Parse + schema check | No duplicate keys, no unresolved references, every value typed |
| DT-2 | Generated files are not stale | Rebuild `@outpost/tokens`; `git diff --exit-code` | Zero diff in `tokens.css` / `tokens.ts` |
| DT-3 | No undefined variables | Collect every `var(--x)` in `apps/**`, `packages/ui/**`; compare to tokens | 0 undefined |
| DT-4 | No dead tokens | Tokens never referenced anywhere | Report; each must be justified or removed |
| DT-5 | No hardcoded colors | Grep hex/rgb/hsl/oklch literals outside the tokens package (allowlist for SVG art) | 0 outside allowlist |
| DT-6 | No hardcoded spacing/radius/font-size that has a token | Lint for px/rem literals that equal a token value | 0 |
| DT-7 | Semantic colors render correctly | Computed color/background for bg, surface, text, muted, accent, success, warn, danger on a probe page | Equal to tokens.json, every theme |
| DT-8 | Type scale renders correctly | Computed font-size, line-height, weight, letter-spacing for h1–h4, body, small, caption, code | Equal to tokens |
| DT-9 | Spacing scale | Measure gaps/paddings on 10 representative components | Every value is a scale step |
| DT-10 | Radii + elevation | Computed border-radius and box-shadow per component class | Equal to tokens |
| DT-11 | Pipeline is wired (mutation test) | Change one color token, rebuild, screenshot a known screen, revert | Rendered pixel region changes |
| DT-12 | Theme parity | Each themed token exists in all themes | No missing pairs |
| DT-13 | Contrast from tokens alone | Compute every text/background and UI/background pair | Text ≥ 4.5:1, large text and UI ≥ 3:1 |
| DT-14 | Motion tokens | Durations/easings used in CSS vs tokens | No literal ms values outside tokens |
| DT-15 | z-index and breakpoint tokens | Same as above | No magic numbers |

## SP: Screen and component parity

| ID | Eval | Method | Pass |
|---|---|---|---|
| SP-1 | Coverage manifest | Every `design/canvas/*.dc.html` mapped to a route (or marked "post-MVP"); list unmapped canvases and unmapped routes | Zero unmapped MVP-scope canvases; coverage % printed |
| SP-2 | No undesigned screens | Every console/site route has a canvas or an explicit "no design" flag | 0 silent routes |
| SP-3 | Pixel diff at 1280 | Per screen, canvas vs app, masked | ≤ *(baseline)*, start at 2% |
| SP-4 | Pixel diff at 768 | Same | ≤ *(baseline)*, or "canvas has no tablet layout" logged as a design gap |
| SP-5 | Pixel diff at 360 | Same | Same |
| SP-6 | Layout landmarks | Bounding boxes of nav, header, main, side panel, footer | Within ±4 px of canvas |
| SP-7 | Static text parity | Visible static strings: canvas vs app | Diff list is empty or every entry whitelisted with a reason |
| SP-8 | Component inventory | Every component in canvases (button variants, inputs, select, table, tabs, badge, modal, toast, code cell, DAG node, dataset card) exists in `packages/ui` with a fixture page | 0 missing |
| SP-9 | Variants and states per component | default, hover, focus, active, disabled, loading, error for each | All present and visually matching |
| SP-10 | Icon system | One icon set, one stroke weight, consistent sizes, no emoji used as icons | Single source |
| SP-11 | Logo | "Signal" mark (dot + solid arc + dashed arc) in console, site, favicon matches the design SVG | Path data identical; legible at 16 px; a mono variant exists |
| SP-12 | og:image | 1200×630 on every public page, matches canvas, text inside safe area | Pixel diff within budget |
| SP-13 | Pipeline/DAG view | Node and edge style for queued / running / succeeded / failed / skipped | Matches canvas |
| SP-14 | Notebook cells | Code, markdown, output, error output, and the sandboxed iframe frame | Matches canvas |
| SP-15 | Data table | Density, header, zebra/hover, sticky header, sort affordance, truncation | Matches canvas |
| SP-16 | Charts | Axis, grid, series colors come from tokens; no library default palettes | 0 default colors |
| SP-17 | Site pages | index, pilot, privacy, terms, 404 | Each matches its canvas |
| SP-18 | Console 404/500 pages | Designed error pages (T0-OPS-ERRORPAGES) | Match canvas; no stack trace visible |

## SM: State matrix (every screen × every state)

| ID | Eval | Pass |
|---|---|---|
| SM-1 | Loading state (skeleton, not blank, not spinner-only) | Present for every data screen |
| SM-2 | Empty state | Meaningful copy + next action on every screen (T1-ONBOARD-EMPTY) |
| SM-3 | Error state | Human message, retry, no raw error text |
| SM-4 | Backend down, mocks active | Visible "demo data" indicator on every screen |
| SM-5 | Offline LAN-only | Every screen renders with all egress blocked |
| SM-6 | Long content | 200-char dataset name, 80-char column names, 10k-row tables: no overflow, no layout break |
| SM-7 | Zero / one / many | 0, 1, 50, 10,000 items: layout holds, pagination/virtualization works |
| SM-8 | Partial failure | One widget fails, the rest of the page still works |
| SM-9 | Permission denied (403) | Designed state, not a blank page |
| SM-10 | First-run (no admin yet) | Forced admin-creation screen matches design (T0-AUTH-FIRSTRUN) |
| SM-11 | Large-dataset states | Progress UI for a 20 GB ingest: percent, rate, ETA, cancel; survives reload |

## IX: Interaction fidelity

| ID | Eval | Pass |
|---|---|---|
| IX-1 | Hover / active / focus per component | Match canvas states |
| IX-2 | Focus ring | Uses tokens, ≥ 3:1 against both adjacent colors, never removed |
| IX-3 | Keyboard-only walk of every screen | All actions reachable, order matches visual order |
| IX-4 | Modal behavior | Focus trap, Esc closes, focus returns to trigger |
| IX-5 | Toasts | Position, duration, stacking per design; announced to screen readers |
| IX-6 | Transitions | Durations/easings equal motion tokens |
| IX-7 | `prefers-reduced-motion` | No non-essential motion |
| IX-8 | No layout shift on interaction | CLS = 0 when opening menus, tabs, expanding rows |
| IX-9 | Destructive actions | Delete dataset/user uses designed confirmation (built in-page, not `confirm()`) |
| IX-10 | Notebook run feedback | Run / running / done / failed states per design |

## CV: Content and voice (project rules)

| ID | Eval | Method | Pass |
|---|---|---|---|
| CV-1 | **No eyebrow/kicker labels** | DOM scan: small, uppercase, mono, accent-colored, or letter-spaced text immediately before h1–h3, plus a manual pass | 0 (headings stand alone) |
| CV-2 | Public copy has no brand/product/institution names | Scan site + console strings against a blocklist (institution names decided to leave out) | 0 hits; category terms only |
| CV-3 | Positioning | Hero and primary CTA frame it as "a better Mage", not "an offline tool"; offline/last-mile appears only as a feature | Manual checklist, signed off |
| CV-4 | Does not look like Mage | Side-by-side review of console vs Mage's UI | Different layout language, palette, iconography; written sign-off |
| CV-5 | Audience | Landing speaks to analysts, data engineers, data scientists | Checklist |
| CV-6 | No placeholder content | Scan for lorem, TODO, "Acme", sample names in shipped screens | 0 |
| CV-7 | No invented claims | Every number/claim on the site traces to a measured result (ties to SCALE-* results) | 0 unsupported |
| CV-8 | Terminology | One glossary (dataset, table, pipeline, run, version...) enforced by a grep list | 0 synonyms in UI |
| CV-9 | Error copy | Each error says what happened + what to do next; no jargon-only text | Review all error strings |
| CV-10 | Heading hierarchy | One h1 per page, no skipped levels | 0 violations |
| CV-11 | Typographic punctuation | Curly quotes/apostrophes in prose, straight in code | 0 violations in prose |
| CV-12 | Legal copy | Real RA 10173 privacy text, terms linked from footer and pilot form (T0-LEGAL-*) | Present, not placeholder |

## AX: Accessibility against the design

| ID | Eval | Pass |
|---|---|---|
| AX-1 | axe-core on every mapped route × theme × 360/1280 | No serious/critical |
| AX-2 | Rendered contrast sampling | Text ≥ 4.5:1 in both themes on every screen |
| AX-3 | Zoom 200% and 400% | No horizontal scroll (except tables/code in their own scroll box), nothing clipped |
| AX-4 | Touch targets | ≥ 44 px on mobile layouts |
| AX-5 | Status never color-only | Every status has text or shape |
| AX-6 | Accessible names | All icon-only buttons labelled |
| AX-7 | Forced-colors mode | Still usable |
| AX-8 | Language + landmarks | `lang` set; main/nav/header present |
| AX-9 | Charts | Text alternative or data table available |
| AX-10 | Notebook outputs | Sandboxed iframe has a title; keyboard escape route |

## PF: Performance and "no jank" (design quality, measured)

| ID | Eval | Pass |
|---|---|---|
| PF-1 | CLS | 0 on all key screens (fonts local, images sized) |
| PF-2 | Console JS bundle | Budget *(baseline)*; reported per route |
| PF-3 | Cold render on weakest target box | Time-to-interactive budget *(baseline)* on the 8 GB / low-end profile |
| PF-4 | Large table scroll | 10k rows at 60 fps-equivalent (virtualized) |
| PF-5 | Font loading | 0 external font requests; no FOIT/FOUT flash |
| PF-6 | Image weights | Site images under budget; og:image under 300 KB |

## XB: Cross-browser/device

| ID | Eval | Pass |
|---|---|---|
| XB-1 | Chromium, Firefox ESR, WebKit pixel diff vs Chromium | ≤ *(baseline)* |
| XB-2 | Minimum supported browser documented and tested | Yes |
| XB-3 | 360 px phone, 768 px tablet, 1920 px desktop | No overlap/clipping |
| XB-4 | Windows + Linux font fallback | Layout holds when local font fails |

**First run order:** DT-1..3 → SP-1/2 (manifest, tells you how big the design gap is) → SP-3..6 → SM → CV-1/2 → AX → the rest.
