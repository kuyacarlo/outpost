import { grep, listFiles, type Hit } from './scan';

// Hex colors: #rgb, #rgba, #rrggbb, #rrggbbaa. Only packages/tokens may contain them.
export const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/;
const HEX_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.astro', '.mdx', '.md', '.html', '.svg', '.json'];

export function findHex(base: string): Hit[] {
  const files = listFiles(base, ['apps', 'packages'], HEX_EXTS, (rel) =>
    rel.startsWith('packages/tokens/') ||
    rel.endsWith('mockServiceWorker.js') || // vendored by `msw init`
    rel.includes('/test/fixtures-guard/'));
  return grep(base, files, HEX);
}

// px lengths in authored styles and markup. Hairlines are 0.0625rem.
export const PX = /(?<![\w-])\d*\.?\d+px\b/;
const PX_EXTS = ['.ts', '.tsx', '.css', '.astro', '.mdx'];

export function findPx(base: string): Hit[] {
  const files = listFiles(base, ['apps', 'packages'], PX_EXTS);
  return grep(base, files, PX);
}
