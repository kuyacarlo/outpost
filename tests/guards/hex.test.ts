import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findHex } from './rules';
import { fmt } from './scan';

const repo = resolve(import.meta.dirname, '../..');

describe('hex guard', () => {
  // The guard must catch a hand-written color, or a green run proves nothing.
  it('flags a hex color written outside packages/tokens', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'hexguard-'));
    mkdirSync(join(tmp, 'apps/x/src'), { recursive: true });
    mkdirSync(join(tmp, 'packages/tokens/src'), { recursive: true });
    writeFileSync(join(tmp, 'apps/x/src/a.css'), '.a { color: #F08A3C; }\n.b { color: var(--accent); }\n');
    writeFileSync(join(tmp, 'packages/tokens/src/tokens.css'), ':root { --accent: #F08A3C; }\n');
    const hits = findHex(tmp);
    expect(hits).toEqual([{ file: 'apps/x/src/a.css', line: 1, match: '#F08A3C' }]);
  });

  it('finds no hand-written hex colors in apps/ or packages/ (outside packages/tokens)', () => {
    const hits = findHex(repo);
    expect(hits, `Use a token (var(--name)) instead:\n${fmt(hits)}`).toEqual([]);
  });
});
