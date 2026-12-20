#!/usr/bin/env node
// Readiness probe: T0-SH-OFFLINE / T0-SH-TELEMETRY
// Assertes zero egress from built outputs and console has local fonts.
// Run: ASTRO_TELEMETRY_DISABLED=1 node scripts/check-offline.mjs && node tests/readiness/no-egress.mjs

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const distDirs = [join(root, "apps/site/dist"), join(root, "apps/console/dist")];

const forbiddenHosts = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "use.typekit.net",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "google-analytics.com",
  "googletagmanager.com",
  "segment.io",
  "mixpanel.com",
  "sentry.io",
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
];

const errors = [];

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

// Check all built files for forbidden external hosts
for (const dir of distDirs) {
  const htmlFiles = walk(dir).filter(f => extname(f) === ".html");
  if (htmlFiles.length === 0) {
    errors.push(`${relative(root, dir)}: no HTML files found after build`);
    continue;
  }
}

const files = distDirs.flatMap(walk);
for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (![".html", ".css", ".js", ".mjs", ".json", ".svg"].includes(ext)) continue;
  const text = readFileSync(file, "utf8");
  const rel = relative(root, file);
  for (const host of forbiddenHosts) {
    if (text.includes(host)) errors.push(`${rel}: forbidden external host ${host}`);
  }
  if (ext === ".html") {
    // Check for <script src="https: or <link href="https: or <img src="https:
    if (/<script[^>]+src=["']https?:/gi.test(text)) {
      if (!/outpost\.example\.com/.test(text)) errors.push(`${rel}: external script src`);
    }
    if (/<link[^>]+href=["']https?:/gi.test(text)) {
      if (!/outpost\.example\.com/.test(text)) errors.push(`${rel}: external link href`);
    }
    if (/<img[^>]+src=["']https?:/gi.test(text)) errors.push(`${rel}: external img src`);
    if (/<iframe[^>]+src=["']https?:/gi.test(text)) errors.push(`${rel}: external iframe src`);
  }
  if (ext === ".css") {
    if (/url\(\s*["']?https?:\//gi.test(text)) errors.push(`${rel}: external CSS url()`);
    if (/@import\s+["']?https?:/gi.test(text)) errors.push(`${rel}: external @import`);
  }
  if (ext === ".js" || ext === ".mjs") {
    if (/fetch\(["'`]https?:/g.test(text)) errors.push(`${rel}: external fetch`);
    if (/XMLHttpRequest[\s\S]{0,80}\.open\(["'](?:GET|POST)["']\s*,\s*["'`]https?:/g.test(text)) errors.push(`${rel}: external XHR`);
    if (/new WebSocket\(["'`]wss?:/g.test(text)) errors.push(`${rel}: external WebSocket`);
    if (/navigator\.sendBeacon\(["'`]https?:/g.test(text)) errors.push(`${rel}: external sendBeacon`);
  }
}

// Console must ship local font files and reference them via relative assets.
const consoleDist = join(root, "apps/console/dist");
const consoleFiles = walk(consoleDist);
const fonts = consoleFiles.filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
if (fonts.length < 3) errors.push(`console ships ${fonts.length} font files (expected >= 3 bundled)`);
const consoleCss = consoleFiles.filter((f) => f.endsWith(".css"));
const hasLocalFontRef = consoleCss.some((f) => /url\([^)]*\.(?:woff2?|ttf)/.test(readFileSync(f, "utf8")));
if (!hasLocalFontRef) errors.push("console CSS has no local @font-face url() references");

if (errors.length) {
  console.error("FAIL readiness probe:");
  for (const err of errors) console.error(` - ${err}`);
  process.exit(1);
}
console.log("PASS readiness probe: zero egress, local fonts bundled");