# @outpost/tokens

Design tokens for Outpost, generated from `design/design-system/tokens.json` — the single source of truth. Never hand-copy hex values into app code.

## Layout

- `src/generated/tokens.css` — `:root` (dark, the default) + `[data-theme="light"]` overrides. Custom properties: colors (`--bg`, `--surface`, `--surface-raised`, `--cell`, `--border`, `--border-strong`, `--text`, `--text-muted`, `--text-subtle`, `--accent`, `--accent-ink`, `--success`, `--info`, `--danger`), font stacks (`--font-family-serif|sans|mono`), type scale (`--font-*`), spacing (`--space-*`, `--gutter`) and radii (`--radius-*`).
- `src/generated/tokens.ts` — typed exports: `color.dark` / `color.light` objects, `colorCssVars`, `fontFamilies`, `typeScale`, `spacing`, `radius`.
- `src/index.ts` — re-exports the generated module.

## Regenerating

```sh
pnpm --filter @outpost/tokens build   # runs scripts/generate.mjs, then tsc
```

`scripts/generate.mjs` reads `../../design/design-system/tokens.json` relative to this package — it deliberately reaches into the `design/` tree because tokens.json is authored there. If that file moves, update the path in the script.

## Rules

- No `px` units in generated CSS (hairlines are `0.0625rem`).
- No `@import`, no `url()`, no external requests — fonts are self-hosted via `@font-face` in consuming apps.
- `tests/no-hex.test.ts` fails if `apps/` or `packages/ui/src/` contain hex literals — use `var(--token)` instead.
