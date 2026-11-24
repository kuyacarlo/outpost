# Taste skill: addendum (2026-11-23/24 rounds)

Add these to the "frontend designs Karlo hates" skill, alongside the existing handoff doc (https://claude.ai/artifact/NwzDamSQB6yrGQzDKrR8kC). Each item is his reaction, then the rule it implies.

## Theme and brightness
- "thanks for the flashbang": a full-bright light theme replaced a dark one without being asked. **Rule:** don't flip a dark product to light-only. If light is added, it is opt-in. Default to a warm dark (#141310-ish ground, off-white text), never pure black or pure white.

## Looking like a competitor
- "at this moment, it looks like mage.ai": a dark UI built from stacked colored block cards reads as one specific competitor. **Rule:** before shipping, name the closest-looking competitor and change the dominant layout pattern, not just the colors.
- "imagine if jupyter notebook were creating their site today": a modern take on a known genre beats a generic SaaS template. **Rule:** pick a reference genre (a lab notebook, a paper) and let it drive type (serif for things people read, mono for machine output) and layout (documents, not dashboards).

## Editors
- "the editor looks like vscode. it is ass.": a file tree, a tab strip and line numbers inside a data tool. **Rule:** a notebook or pipeline is a document. Use execution-count gutters `[3]`, outputs directly under cells, prose cells between code cells. No file tree, no editor tabs, no line-number gutter.

## Demos
- "dont the main UI switch to other roles pretty much? and i dont see live demo for it.": a role switcher that only changed text, and a hero that did nothing until clicked. **Rule:** if a switcher offers roles, each role gets a visibly different workspace (different side panel, different artifacts). Hero demos play on their own (cells run, outputs appear, side panels react), can be paused, respect reduced motion, and never shift layout.

## Positioning
- "it shouldnt show that it is for offline use, we frame it like that, only on the features": **Rule:** the headline names what the product is (notebooks that run pipelines). A constraint it handles well (offline, brownouts) goes in a feature section, never the hero.

## Machine vitals
- "i have never seen a tool that shows power, link, storage on the actual thing. this is shit.": **Rule:** no hardware vitals in the app chrome or on the dashboard. They belong in Settings › System.

## Kept from earlier rounds (still true)
No eyebrows/kickers · no brand names in copy · no invented proof · no slogans · no code under CTAs · no decorative effects · one accent meaning · every control works · no layout shift · rem only, no px · 2.75rem targets.
