import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export interface Hit { file: string; line: number; match: string }

const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.vite', 'test-results', 'playwright-report', 'coverage']);

/** Walk `roots` under `base` and return files whose extension is in `exts`, minus `skip(rel)`. */
export function listFiles(base: string, roots: string[], exts: string[], skip: (rel: string) => boolean = () => false): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: string[];
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      if (SKIP_DIRS.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (exts.some((e) => name.endsWith(e)) && !skip(relative(base, full))) out.push(full);
    }
  };
  for (const r of roots) walk(join(base, r));
  return out;
}

/** Every regex match in the given files, with 1-based line numbers. */
export function grep(base: string, files: string[], re: RegExp): Hit[] {
  const hits: Hit[] = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((text, i) => {
      for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')))
        hits.push({ file: relative(base, f), line: i + 1, match: m[0] });
    });
  }
  return hits;
}

export const fmt = (hits: Hit[]) => hits.map((h) => `${h.file}:${h.line} ${h.match}`).join('\n');
