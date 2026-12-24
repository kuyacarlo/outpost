#!/usr/bin/env node
/* Probe: T0-SH-OFFLINE
   Claim: With all outbound network blocked, the console loads with no CDN, font, analytics
          or LLM API requests and every screen works.
   Tier: 0 | Area: selfhosted | applies_if: offline_first
   Run: node tests/readiness/no-egress.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR (build output missing, so the served bundle cannot be checked) */

import { readFileSync } from "node:fs";
import { extname, relative } from "node:path";
import {
  assert,
  createProbe,
  failSetup,
  REPO_ROOT,
  repoPath,
  walkFiles,
} from "./lib/harness.mjs";

const ID = "T0-SH-OFFLINE";
const { check, stats } = createProbe(ID);

// Any request to one of these is egress the node cannot make offline.
const FORBIDDEN_HOSTS = [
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

const DIST_DIRS = ["apps/site/dist", "apps/console/dist"];
const SOURCE_DIRS = [
  "apps/site/src",
  "apps/console/src",
  "apps/site/public",
  "apps/console/public",
  "packages/ui/src",
  "packages/fixtures/src",
  "packages/tokens/src",
];
const TEMPLATE_EXT = new Set([".astro", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".css", ".html", ".json"]);
const FONT_EXT = /\.(woff2?|ttf|otf)$/i;

const read = (file) => readFileSync(file, "utf8");
const rel = (file) => relative(REPO_ROOT, file);

function scanHosts(files) {
  const hits = [];
  for (const file of files) {
    if (!TEMPLATE_EXT.has(extname(file).toLowerCase())) continue;
    const text = read(file);
    for (const host of FORBIDDEN_HOSTS) {
      if (text.includes(host)) hits.push(`${rel(file)}: ${host}`);
    }
  }
  return hits;
}

// Markup/CSS/JS forms that would make the browser call out at runtime.
function scanExternalRequests(files) {
  const hits = [];
  const rules = [
    [/<script[^>]+src=["']https?:\/\//gi, "external script"],
    [/<link[^>]+href=["']https?:\/\//gi, "external link"],
    [/<img[^>]+src=["']https?:\/\//gi, "external image"],
    [/<iframe[^>]+src=["']https?:\/\//gi, "external frame"],
    [/url\(\s*["']?https?:\/\//gi, "external CSS url()"],
    [/@import\s+["']?https?:\/\//gi, "external @import"],
    [/fetch\(\s*["'`]https?:\/\//g, "external fetch"],
    [/new WebSocket\(\s*["'`]wss?:\/\//g, "external WebSocket"],
    [/navigator\.sendBeacon\(\s*["'`]https?:\/\//g, "external sendBeacon"],
  ];
  for (const file of files) {
    if (!TEMPLATE_EXT.has(extname(file).toLowerCase())) continue;
    const text = read(file);
    for (const [pattern, label] of rules) {
      pattern.lastIndex = 0;
      if (pattern.test(text)) hits.push(`${rel(file)}: ${label}`);
    }
  }
  return hits;
}

const sourceFiles = SOURCE_DIRS.flatMap((dir) => walkFiles(dir));
const distFiles = DIST_DIRS.filter((dir) => walkFiles(dir).length > 0).flatMap((dir) => walkFiles(dir));
const distBuilt = DIST_DIRS.every((dir) => walkFiles(dir).some((f) => f.endsWith(".html")));

try {
  await check("the source tree references no CDN, font, analytics or LLM host", async () => {
    const hits = scanHosts(sourceFiles);
    assert(hits.length === 0, `forbidden host(s): ${hits.join("; ")}`);
    return `scanned ${sourceFiles.length} files in ${SOURCE_DIRS.length} source trees`;
  });

  await check("source templates request no external script, style, image, frame or API", async () => {
    const hits = scanExternalRequests(sourceFiles);
    assert(hits.length === 0, hits.join("; "));
  });

  await check("the site ships its own font files and references them relatively", async () => {
    const fonts = walkFiles("apps/site/public/fonts").filter((f) => FONT_EXT.test(f));
    assert(fonts.length >= 3, `apps/site/public/fonts holds ${fonts.length} font files (expected >= 3)`);
    const css = read(repoPath("apps/site/src/styles/global.css"));
    const fontFaces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
    assert(fontFaces.length > 0, "apps/site/src/styles/global.css declares no @font-face");
    const remote = fontFaces.filter((face) => /url\(\s*["']?https?:/i.test(face));
    assert(remote.length === 0, `site @font-face points at a remote URL: ${remote[0]}`);
    return `${fonts.length} font files, ${fontFaces.length} @font-face rules`;
  });

  await check("the console bundles fonts from @fontsource, not a font service", async () => {
    const css = read(repoPath("apps/console/src/styles/base.css"));
    const imports = css.match(/@import\s+["']@fontsource\/[^"']+["']/g) ?? [];
    assert(imports.length >= 3, `console imports ${imports.length} @fontsource packages (expected >= 3)`);
    assert(!/@import\s+["']https?:\/\//i.test(css), "console CSS imports a remote stylesheet");
    return `${imports.length} @fontsource imports`;
  });

  if (distBuilt) {
    await check("the built site and console reference no external host", async () => {
      const hits = scanHosts(distFiles);
      assert(hits.length === 0, `forbidden host(s): ${hits.join("; ")}`);
      const requests = scanExternalRequests(distFiles);
      assert(requests.length === 0, requests.join("; "));
      const html = distFiles.filter((f) => f.endsWith(".html")).length;
      const bundledFonts = distFiles.filter((f) => FONT_EXT.test(f)).length;
      assert(bundledFonts >= 3, `built output ships ${bundledFonts} font files (expected >= 3)`);
      return `${distFiles.length} built files, ${html} HTML, ${bundledFonts} font files`;
    });
  }
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`);
}

const { passed, failed } = stats();
if (failed > 0) {
  console.log(`RESULT ${ID}: ${passed} passed, ${failed} failed out of ${passed + failed}`);
  process.exit(1);
}
if (!distBuilt) {
  // Source checks passed, but the served bundle is what ships: without a build this probe
  // cannot verify the claim, so it reports ERROR rather than a pass it did not earn.
  console.log(`FAIL build - ${DIST_DIRS.join(" and ")} are not built; run pnpm build and rerun`);
  console.log(`RESULT ${ID}: ${passed} source checks passed, built output not verified`);
  process.exit(2);
}
console.log(`RESULT ${ID}: ${passed} passed, 0 failed out of ${passed} (source tree + built output)`);
process.exit(0);
