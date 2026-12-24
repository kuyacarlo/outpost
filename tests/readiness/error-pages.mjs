#!/usr/bin/env node
/* Probe: T0-OPS-ERRORPAGES
   Claim: Custom 404 and 500 on site and console; no stack traces in production mode.
   Tier: 0 | Area: ops | applies_if: true
   Run: node tests/readiness/error-pages.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  readRepoFile,
} from "./lib/harness.mjs";

const ID = "T0-OPS-ERRORPAGES";
const { check, finish } = createProbe(ID);

const SITE_404 = "apps/site/src/pages/404.astro";
const SITE_500 = "apps/site/src/pages/500.astro";
const CONSOLE_404 = "apps/console/src/routes/NotFound.tsx";
const CONSOLE_500 = "apps/console/src/routes/Error500.tsx";

// Stack frames as they appear in a thrown error: "at fn (/path/file.js:12:3)" or "at /path:12:3".
const STACK_FRAME = /\bat\s+[^\n]*:\d+:\d+/;

const app = bootApi();
let tmpSite = "";

try {
  await check("the site has a custom 404 page", async () => {
    const page = readRepoFile(SITE_404);
    assert(/page not found/i.test(page), `${SITE_404} has no "Page not found" heading`);
    assert(/href="\/"/.test(page), `${SITE_404} offers no way back to the home page`);
  });

  await check("the site has a custom 500 page", async () => {
    const page = readRepoFile(SITE_500);
    assert(/something went wrong/i.test(page), `${SITE_500} has no error heading`);
    assert(/href="\/"/.test(page), `${SITE_500} offers no way back to the home page`);
  });

  await check("the console has a custom 404 route", async () => {
    const page = readRepoFile(CONSOLE_404);
    assert(/page not found/i.test(page), `${CONSOLE_404} has no "Page not found" heading`);
    assert(/to="\/overview"/.test(page), `${CONSOLE_404} offers no link back into the console`);
  });

  await check("the console has a custom 500 route", async () => {
    const page = readRepoFile(CONSOLE_500);
    assert(/something went wrong/i.test(page), `${CONSOLE_500} has no error heading`);
    assert(/to="\/overview"/.test(page), `${CONSOLE_500} offers no link back into the console`);
  });

  await check("the error pages expose no stack traces", async () => {
    const offenders = [];
    for (const rel of [SITE_404, SITE_500, CONSOLE_404, CONSOLE_500]) {
      const frame = STACK_FRAME.exec(readRepoFile(rel))?.[0];
      if (frame) offenders.push(`${rel}: ${frame.trim()}`);
    }
    assert(offenders.length === 0, `stack-frame text in error pages: ${offenders.join("; ")}`);
  });

  await check("the static host falls back to the site 404 page", async () => {
    tmpSite = mkdtempSync(join(tmpdir(), "outpost-errpages-"));
    mkdirSync(tmpSite, { recursive: true });
    writeFileSync(join(tmpSite, "index.html"), "<!doctype html><title>home</title>");
    writeFileSync(join(tmpSite, "404.html"), "<!doctype html><title>missing</title><h1>Page not found</h1>");
    const node = bootApi({ siteDist: tmpSite });
    try {
      const nodeBase = (await node.listen(0)).url;
      const api = createClient(() => nodeBase);
      const res = await api("/no-such-page");
      assert(res.status === 404, `GET /no-such-page returned ${res.status}, expected 404`);
      assert(/Page not found/.test(res.text), `404 fallback did not serve the custom page: ${res.text}`);
    } finally {
      await node.close();
    }
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
if (tmpSite) rmSync(tmpSite, { recursive: true, force: true });
process.exit(finish());
