#!/usr/bin/env node
/* Probe: T0-OPS-SUPPORT
   Claim: A support channel is visible on the site and in the console (works offline:
          shows contact + exportable diagnostics).
   Tier: 0 | Area: ops | applies_if: true
   Run: node tests/readiness/support-link.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  readRepoFile,
  repoFileExists,
} from "./lib/harness.mjs";

const ID = "T0-OPS-SUPPORT";
const { check, finish } = createProbe(ID);

const FOOTER = "apps/site/src/components/Footer.astro";
const SITE_500 = "apps/site/src/pages/500.astro";
const APPSHELL = "apps/console/src/components/AppShell.tsx";
const SETTINGS = "apps/console/src/routes/Settings.tsx";
const FIXTURE_SETTINGS = "packages/fixtures/src/settings.ts";
const SUPPORT_ROUTES = ["apps/site/src/pages/support.astro", "apps/site/src/pages/support/index.astro"];

const app = bootApi();

try {
  await check("the site footer exposes a support contact", async () => {
    const footer = readRepoFile(FOOTER);
    assert(/Contact/i.test(footer), `${FOOTER} has no contact column`);
    assert(/href="\/pilot"/.test(footer), `${FOOTER} has no route to the pilot/support request`);
  });

  await check("the site 500 page links to a support route that exists", async () => {
    const page = readRepoFile(SITE_500);
    const href = /href="(\/[^"]*support[^"]*)"/i.exec(page)?.[1];
    assert(href, `${SITE_500} has no support link`);
    const served = SUPPORT_ROUTES.some((rel) => repoFileExists(rel));
    assert(served, `${SITE_500} links to ${href} but no site page serves ${href}`);
  });

  await check("the console header links to the support settings", async () => {
    const shell = readRepoFile(APPSHELL);
    assert(/helpHref="\/settings\/support"/.test(shell), `${APPSHELL} has no support link in the header`);
  });

  await check("the console support panel shows contact details and a diagnostics export", async () => {
    const settings = readRepoFile(SETTINGS);
    assert(/settingsFx\.support\.email/.test(settings), `${SETTINGS} does not show the support contact address`);
    assert(/fetch\("\/api\/diagnostics"\)/.test(settings), `${SETTINGS} has no diagnostics export`);
  });

  await check("the support contact is a real address, not a placeholder", async () => {
    const fixtures = readRepoFile(FIXTURE_SETTINGS);
    assert(!/\[SUPPORT EMAIL\]/.test(fixtures), `${FIXTURE_SETTINGS} still carries the [SUPPORT EMAIL] placeholder`);
    const email = /email:\s*"([^"]+)"/.exec(fixtures)?.[1] ?? "";
    assert(/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(email), `support email is not an address: ${JSON.stringify(email)}`);
    return `contact: ${email}`;
  });

  await check("GET /api/diagnostics exports logs and versions, never table data", async () => {
    const node = bootApi();
    try {
      const nodeBase = (await node.listen(0)).url;
      const api = createClient(() => nodeBase);
      const res = await api("/api/diagnostics");
      assert(res.status === 200, `GET /api/diagnostics returned ${res.status}: ${res.text}`);
      const payload = res.body?.data ?? {};
      assert(typeof payload.node === "string" && payload.node !== "", `no node in the diagnostics export: ${res.text}`);
      assert(typeof payload.version === "string" && payload.version !== "", `no version in the diagnostics export: ${res.text}`);
      assert(/never table data/i.test(payload.note ?? ""), `export does not state its data boundary: ${res.text}`);
      assert(!("rows" in payload) && !("tables" in payload), `export carries table data: ${res.text}`);
    } finally {
      await node.close();
    }
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
