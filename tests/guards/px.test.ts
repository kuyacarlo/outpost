import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findPx } from './rules';
import { fmt } from './scan';

const repo = resolve(import.meta.dirname, '../..');

describe('px guard', () => {
  it('flags px lengths and ignores rem', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'pxguard-'));
    mkdirSync(join(tmp, 'apps/x/src'), { recursive: true });
    writeFileSync(join(tmp, 'apps/x/src/a.css'), '.a { border: 1px solid; }\n.b { border: 0.0625rem solid; }\n');
    writeFileSync(join(tmp, 'apps/x/src/b.tsx'), 'const s = { width: "0.5px" };\n');
    expect(findPx(tmp).map((h) => h.match)).toEqual(['1px', '0.5px']);
  });

  it('finds no px in authored CSS/TS/TSX/Astro/MDX', () => {
    const hits = findPx(repo);
    expect(hits, `Use rem/em/%/ch/vw (hairlines 0.0625rem):\n${fmt(hits)}`).toEqual([]);
  });
});
