#!/usr/bin/env node
/* Probe: T0-OPS-MONITOR
   Claim: Errors are captured to a local log the admin can view and export (no cloud error service).
   Tier: 0 | Area: ops | applies_if: true
   Run: node tests/readiness/local-error-log.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import { readFileSync } from "node:fs";
import { relative } from "node:path";
import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  REPO_ROOT,
  walkFiles,
} from "./lib/harness.mjs";

const ID = "T0-OPS-MONITOR";
const { check, finish } = createProbe(ID);

// Cloud error/analytics SDKs the node must not wire in.
const CLOUD_ERROR_SERVICES =
  /sentry|bugsnag|rollbar|logrocket|datadog|newrelic|posthog|mixpanel|segment\.io|browser\.sentry/i;
const SOURCE_DIRS = ["apps/console/src", "apps/site/src", "packages/ui/src", "packages/fixtures/src"];
const TEXT_EXT = /\.(ts|tsx|js|mjs|jsx|astro|css|html|json)$/;

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

try {
  await check("an admin can view the captured error log", async () => {
    const res = await api("/api/settings/error-log");
    assert(res.status === 200, `GET /api/settings/error-log returned ${res.status}: ${res.text}`);
    const entries = res.body?.data ?? [];
    assert(Array.isArray(entries) && entries.length > 0, `error log is empty: ${res.text}`);
    for (const entry of entries) {
      assert(typeof entry.message === "string" && entry.message !== "", `entry has no message: ${JSON.stringify(entry)}`);
      assert(typeof entry.level === "string" && entry.level !== "", `entry has no level: ${JSON.stringify(entry)}`);
    }
    return `${entries.length} entries`;
  });

  await check("the log is read from the node's local store", async () => {
    const res = await api("/api/settings/error-log");
    const served = res.body?.data ?? [];
    const local = app.kv.get("errorLog", []);
    assert(served.length === local.length, `served ${served.length} entries, node store holds ${local.length}`);
    assert(
      JSON.stringify(served) === JSON.stringify(local),
      "served entries differ from the node's local error log",
    );
  });

  await check("the log can be rotated down to a cap", async () => {
    const res = await api(
      "/api/settings/error-log/rotate",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ maxEntries: 2 }),
      },
    );
    assert(res.status === 200, `POST /api/settings/error-log/rotate returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    assert(res.body?.data?.cappedEntries === 2, `cappedEntries is ${res.body?.data?.cappedEntries}: ${res.text}`);
    const after = await api("/api/settings/error-log");
    const entries = after.body?.data ?? [];
    assert(entries.length === 2, `log still holds ${entries.length} entries after rotating to 2`);
  });

  await check("an admin can export the log", async () => {
    const res = await api("/api/settings/error-log/export");
    assert(res.status === 200, `GET /api/settings/error-log/export returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    const exported = res.body?.data?.entries ?? [];
    const live = (await api("/api/settings/error-log")).body?.data ?? [];
    assert(Array.isArray(exported), `export carries no entries array: ${res.text}`);
    assert(exported.length === live.length, `export has ${exported.length} entries, live log has ${live.length}`);
  });

  await check("no cloud error service is wired into the apps", async () => {
    const hits = [];
    for (const dir of SOURCE_DIRS) {
      for (const file of walkFiles(dir)) {
        if (!TEXT_EXT.test(file)) continue;
        const text = readFileSync(file, "utf8");
        if (CLOUD_ERROR_SERVICES.test(text)) hits.push(relative(REPO_ROOT, file));
      }
    }
    assert(hits.length === 0, `cloud error service referenced in: ${hits.join(", ")}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
