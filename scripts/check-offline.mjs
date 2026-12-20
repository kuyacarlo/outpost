#!/usr/bin/env node
// Offline KPI: built site + console must not reference CDNs, font services,
// analytics or LLM APIs, and console fonts must be bundled locally.

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const dirs = [join(root, "apps/site/dist"), join(root, "apps/console/dist")];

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

for (const dir of dirs) {
  if (!existsSync(join(dir, "index.html"))) {
    errors.push(`missing build output: ${relative(root, join(dir, "index.html"))}`);
    continue;
  }
}

const files = dirs.flatMap(walk);
for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (![".html", ".css", ".js", ".mjs", ".json", ".svg"].includes(ext)) continue;
  const text = readFileSync(file, "utf8");
  const rel = relative(root, file);
  for (const host of forbiddenHosts) {
    if (text.includes(host)) errors.push(`${rel}: forbidden external host ${host}`);
  }
  if (ext === ".html") {
    const patterns = [
      /<script[^>]+\bsrc\s*=\s*["']https?:\/\//gi,
      /<link[^>]+\bhref\s*=\s*["']https?:\/\/(?![^"']*outpost\.example\.com)[^"']+["'][^>]*\brel\s*=\s*["'](?:stylesheet|preload|prefetch|preconnect|dns-prefetch|modulepreload|icon|manifest)/gi,
      /<link[^>]+\brel\s*=\s*["'](?:stylesheet|preload|prefetch|preconnect|dns-prefetch|modulepreload|icon|manifest)[^>]*\bhref\s*=\s*["']https?:\/\/(?![^"']*outpost\.example\.com)/gi,
      /<img[^>]+\bsrc\s*=\s*["']https?:\/\//gi,
      /<iframe[^>]+\bsrc\s*=\s*["']https?:\/\//gi,
    ];
    for (const re of patterns) {
      if (re.test(text)) errors.push(`${rel}: external runtime resource reference`);
    }
  }
  if (ext === ".css") {
    const patterns = [/url\(\s*["']?https?:\/\//gi, /@import\s+(?:url\()?["']?https?:\/\//gi];
    for (const re of patterns) {
      if (re.test(text)) errors.push(`${rel}: external CSS resource`);
    }
  }
  if (ext === ".js" || ext === ".mjs") {
    const patterns = [
      /fetch\(\s*["'`]https?:\/\//g,
      /XMLHttpRequest[\s\S]{0,80}\.open\(\s*["'](?:GET|POST)["']\s*,\s*["'`]https?:\/\//g,
      /new WebSocket\(\s*["'`]wss?:\/\//g,
      /navigator\.sendBeacon\(\s*["'`]https?:\/\//g,
    ];
    for (const re of patterns) {
      if (re.test(text)) errors.push(`${rel}: external runtime request in JS`);
    }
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
  console.error("FAIL offline scan:");
  for (const err of errors) console.error(` - ${err}`);
  process.exit(1);
}
console.log(`PASS offline scan (${files.length} built files, ${fonts.length} local font files)`);
