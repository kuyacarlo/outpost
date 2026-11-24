# Outpost

Outpost is self-hosted notebooks that run as pipelines. You write SQL and Python in cells, see the output under every cell, and schedule the same notebook as a tested pipeline. Files live in git, tables are versioned, and everything runs on your own hardware. Working without a network is one of its features, not its pitch.

The brand should feel like a lab notebook at night: warm dark ground, serif for the things people read (headlines, prose cells), mono for the things machines produce (code, counts, data), and one orange that means "act here". It must never look like a dark pipeline-block tool (stacked block cards, purple glow) or like a code editor (file tree, tab strip, line-number gutter).

## Content fundamentals

- **Voice:** direct, technical, a little dry. Write like a good README, not a pitch deck. Short sentences. Verbs first.
- **Lead with notebooks and pipelines, not the network.** Offline operation, brownout safety and USB sync belong in feature sections and docs, said plainly.
- **No brand names in public copy.** Use the category (survey apps, open table format, experiment tracking, cluster SQL engine). Languages, file formats and protocols are fine: SQL, Python, R, Parquet, CSV, GeoPackage, S3, Git.
- **No invented proof.** No customer logos, no made-up metrics. Show the product working instead.
- **Code is copy.** Real file names (`pipelines/highland_crop_survey.py`), real calls (`outpost.table("clean.join_weather", snapshot=41)`), real column names.
- **Placeholders are loud:** unknown facts appear as `[YOUR PRICE]`, `[LICENSE]`, never as plausible fakes.

## Visual foundations

- **Dark first, warm.** `bg` #141310 is the ground; `surface-raised` holds panels and the hero notebook frame; `cell` fills code cells and nothing else. Text is warm off-white, never pure white; black is never pure black. A light theme mirrors every token.
- **Borders, not shadows.** Structure comes from `border` hairlines (0.0625rem). `border-strong` is for controls so they meet 3:1.
- **One accent meaning.** `accent` (orange #F08A3C) marks primary buttons, links, focus and the bar on the selected or running cell. Never syntax, charts, badges or decoration. Text on it uses `accent-ink`.
- **States carry a glyph.** `success` ✓, `danger` ✕ or !, `info` for chart bars and syntax functions. Never color alone.
- **Type:** Newsreader (serif) for headlines, notebook titles and markdown-cell headings; Geist for UI and body; Geist Mono for code, execution counts, data and status. Serif headlines use weight 500 and -0.015em tracking, never the tight negative tracking of a sans display face.
- **Units:** rem everywhere, hairlines 0.0625rem, no px. Text floor 1rem (pending a decision on 1.5rem). Targets at least 2.75rem.
- **No texture.** No gradients, glows, glass, dot grids or drop shadows.

## The notebook pattern (core of the product)

- A notebook is a document, not an IDE. No file tree, no tab strip, no line numbers.
- Each cell row: a 4rem mono gutter on the left with the execution count `[3]` (`[*]` while running, `[ ]` never run), then the cell.
- **Code cells** sit on `cell` with `radius-sm`, a mono label line (`sql · block clean_survey`, optional state on the right), then the code.
- **Output** sits directly under its cell on the page ground, no box: tables with hairline rows, bar charts in `info`, or a one-line result with a ✓.
- **Markdown cells** are serif headings (1.5–1.625rem) with muted body text, aligned to the cell column.
- The **selected or running** cell gets a 0.1875rem `accent` bar on its left edge.
- Outputs reserve their space so running never shifts layout.

## Logo

The Signal mark: a filled dot in `accent` (the node), one solid arc in `text` (local work), one dashed arc in `text` (the link that isn't there yet). The wordmark is "Outpost" in Geist 600 with -0.03em tracking.

```svg
<svg viewBox="0 0 32 32" fill="none">
  <circle cx="8" cy="24" r="3.4" fill="#F08A3C"/>
  <path d="M8 15a9 9 0 0 1 9 9" stroke="#EDE8DF" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M8 6a18 18 0 0 1 18 18" stroke="#EDE8DF" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3.2 4.2"/>
</svg>
```

- App icon: the mark in `bg` on an `accent` square with `radius-md`. Minimum size 16px.
- Never recolor the arcs to `accent`, never add a container or glow.

## Product UI patterns

- **App shell:** top bar with logo, `/ node-name`, tabs (Overview, Pipelines, Tables, Notebooks, Sync, Settings), Help, user, Sign out. Active tab is `text` with a 0.125rem underline. No sidebar, no status bar.
- **Pipelines and Notebooks** use the notebook pattern. Pipelines add a right column: a lineage rail (dots on a hairline, each with a mono status line) and "Ask about this pipeline".
- **Overview leads with runs:** 24-hour run timeline, needs attention (with links), recent runs, table freshness.
- **Machine health** (storage, UPS, kernels) lives only in Settings › System.
- **Settings** sections: Your account, Users, Modules, System, Backups, Updates, Support, API tokens, Error log, Delete data.
