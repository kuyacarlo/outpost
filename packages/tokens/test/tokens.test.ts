import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without types
import { generate } from '../scripts/generate.mjs';
import { tokens, TYPE_FLOOR } from '../src/tokens';

const pkg = resolve(import.meta.dirname, '..');

describe('generated tokens', () => {
  // Outputs must match a fresh run of the generator, so nobody hand-edits them.
  it.each(['tokens.json', 'src/tokens.css', 'src/tokens.ts'])('%s is up to date', (file) => {
    const fresh = (generate() as Record<string, string>)[file];
    expect(readFileSync(resolve(pkg, file), 'utf8')).toBe(fresh);
  });

  it('light mirrors every dark color token', () => {
    expect(Object.keys(tokens.color.light).sort()).toEqual(Object.keys(tokens.color.dark).sort());
  });

  it('dark is the default on :root and light is opt-in via data-theme', () => {
    const css = readFileSync(resolve(pkg, 'src/tokens.css'), 'utf8');
    expect(css).toMatch(/:root \{\n {2}color-scheme: dark;\n {2}--bg: /);
    expect(css).toContain(':root[data-theme="light"] {');
  });

  it('has exactly one type-floor token and every font size goes through it', () => {
    const css = readFileSync(resolve(pkg, 'src/tokens.css'), 'utf8');
    expect(css.match(/--type-floor:/g)).toHaveLength(1);
    expect(TYPE_FLOOR).toBe('1rem');
    const sizes = css.match(/--type-[a-z-]+-size: [^;]+;/g) ?? [];
    expect(sizes.length).toBe(Object.keys(tokens.type).length);
    for (const s of sizes) expect(s).toContain('max(var(--type-floor),');
  });
});
