# Outpost — agent rules

Self-hosted notebooks that run as pipelines. Build spec: `docs/HANDOFF.md` (read it fully). Taste rules: `docs/taste-skill-addendum.md` + the `anti-slop-design` skill.

## Sources of truth

- Values (color, type, spacing, radii): `design/design-system/tokens.json` + `README.md`. Generate CSS from tokens; never hand-copy hex.
- Layout and copy: `design/canvas/*.dc.html` (holes `{{ }}`, `class Component` state). Visual check: `design/mockups/*.png`, `design/previews/*.html`.
- Launch readiness: `.readiness/` (drafts; humans promote). Probes go in `tests/readiness/`.

## Stack (from the handoff)

pnpm workspace: `apps/site` (Astro + MDX), `apps/console` (React + TS + Vite, TanStack Router + Query, CodeMirror 6, MSW mock API), `packages/tokens`, `packages/ui`, `packages/fixtures`. CSS variables + CSS modules. Vitest + Testing Library; Playwright for routes. No backend in this pass.

## Hard rules

- The notebook is a document: execution-count gutter, outputs under cells, no file tree, no tab strip, no line numbers.
- No eyebrows, no brand/product names in public copy, no invented proof, no slogans, no em dashes, no code under CTAs, no decorative effects, no machine vitals in chrome.
- Dark warm default; light is opt-in and mirrors every token. One accent meaning.
- Every control works; nothing shifts layout. Loading / empty / error states on every console panel.
- No px (rem/em/%/ch/vw, hairlines 0.0625rem). Type floor is one token (1rem, pending owner).
- Offline: self-host fonts, icons, assets. Zero runtime requests to CDNs, font services, analytics or LLM APIs.
- `[BRACKETS]` stay visible. Sample data lives in `packages/fixtures`, never in components.
- "Outpost" is a working name: keep it in one constant.

## Working rules

- State assumptions first. TDD. pnpm only. Podman, not Docker.
- Signed commits (`git commit -S -s`), one purpose each, `feat/` `fix/` `chore/` branches. Stage explicit paths. Never `--no-verify`. Never push unless the owner asks.
- One short comment per functional block.
