#!/usr/bin/env node
/* Probe: T0-LEGAL-NEVERSYNC
   Claim: Datasets tagged never-sync (PII, community-owned) never appear in any sync
          bundle or hub write.
   Tier: 0 | Area: legal | applies_if: true | fix_policy: never | confidence: deterministic
   Run: node tests/readiness/never-sync.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR (harness could not be set up) */

import { createOutpostServer } from "../../apps/api/server.mjs";

// Fixture catalog: raw.survey_responses carries the "PII · never sync" tag; the sync
// fixture lists raw.crop_survey_forms and raw.community_maps as never-synced.
const PII_DATASET = "raw.survey_responses";
const ELIGIBLE_DATASET = "clean.join_weather";
const NEVER_SYNC_TAG = /never[- ]?sync/i;

const app = createOutpostServer({
  dbPath: ":memory:",
  siteDist: undefined,
  consoleDist: undefined,
});

// ---------- harness ----------
let base = "";
async function api(path, init = {}) {
  const res = await fetch(`${base}${path}`, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

let passed = 0;
let failed = 0;
const ok = (n, name) => {
  passed++;
  console.log(`ok ${n} - ${name}`);
};
const fail = (n, name, why) => {
  failed++;
  console.log(`FAIL ${n} - ${name}: ${why}`);
};
async function check(n, name, fn) {
  try {
    const note = await fn();
    ok(n, name);
    if (note) console.log(`  ${note}`);
  } catch (e) {
    fail(n, name, e.message);
  }
}
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

// Token match so "crop_survey_forms" does not match a bundle that only says "crop_survey".
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentions = (text, table) => new RegExp(`(^|[^\\w.])${escapeRe(table)}([^\\w.]|$)`).test(text);

let neverSyncTables = new Set();
let neverSyncList = [];

async function setup() {
  const started = await app.listen(0);
  base = started.url;

  const tablesRes = await api("/api/tables");
  assert(tablesRes.status === 200, `GET /api/tables returned ${tablesRes.status}`);
  const fqNames = tablesRes.body?.data ?? [];
  assert(fqNames.length > 0, "table catalog is empty; fixtures not loaded");

  const syncRes = await api("/api/sync");
  assert(syncRes.status === 200, `GET /api/sync returned ${syncRes.status}`);
  neverSyncList = syncRes.body?.data?.neverSynced ?? [];

  // A dataset is never-sync if either the sync policy lists it or the catalog tags it.
  for (const entry of neverSyncList) neverSyncTables.add(entry.table);
  for (const fq of fqNames) {
    const detail = await api(`/api/tables/${fq.replace(".", "/")}`);
    assert(detail.status === 200, `GET table detail ${fq} returned ${detail.status}`);
    const tags = detail.body?.data?.tags ?? [];
    if (tags.some((t) => NEVER_SYNC_TAG.test(t))) neverSyncTables.add(fq);
  }
  assert(
    neverSyncTables.size > 0,
    "no never-sync dataset found in fixtures (expected PII/community-owned tables)",
  );
}

// ---------- checks ----------
let n = 0;
const names = () => [...neverSyncTables].map((fq) => fq.split(".").pop());

async function run() {
  console.log("=== T0-LEGAL-NEVERSYNC: never-sync datasets stay out of bundles and hub writes ===\n");
  console.log(`never-sync datasets under test: ${[...neverSyncTables].join(", ")}\n`);

  await check(++n, "never-sync policy is declared for PII / community-owned datasets", async () => {
    assert(neverSyncList.length > 0, "GET /api/sync returns no neverSynced list");
    const bad = neverSyncList.filter(
      (e) => !NEVER_SYNC_TAG.test(e.tag ?? "") || !NEVER_SYNC_TAG.test(e.reason ?? ""),
    );
    assert(bad.length === 0, `entries without a never-sync reason: ${JSON.stringify(bad)}`);
  });

  await check(++n, "no queued sync bundle carries a never-sync dataset", async () => {
    const sync = await api("/api/sync");
    const queue = sync.body?.data?.queue ?? [];
    const hits = queue.filter((item) =>
      [...neverSyncTables].some((fq) => mentions(String(item.tables ?? ""), fq))
      || names().some((bare) => mentions(String(item.tables ?? ""), bare)),
    );
    assert(hits.length === 0, `never-sync dataset queued: ${JSON.stringify(hits)}`);
    return `checked ${queue.length} queued bundle(s)`;
  });

  await check(++n, "every catalog dataset tagged never-sync is on the never-sync list", async () => {
    const listed = new Set(neverSyncList.map((e) => e.table));
    const missing = [...neverSyncTables].filter((fq) => !listed.has(fq));
    assert(
      missing.length === 0,
      `tagged never-sync but absent from the sync policy: ${missing.join(", ")}`,
    );
  });

  // Seed the queue as a run would: one never-sync dataset, one eligible dataset.
  const sync = app.kv.get("sync", {});
  const seeded = [
    {
      bundle: "b-probe-pii",
      tables: `${PII_DATASET} · snap 7`,
      sizeMb: 4,
      createdAt: new Date().toISOString(),
      destination: "main-campus",
      status: "queued",
    },
    {
      bundle: "b-probe-eligible",
      tables: `${ELIGIBLE_DATASET} · snap 41`,
      sizeMb: 18,
      createdAt: new Date().toISOString(),
      destination: "main-campus",
      status: "queued",
    },
  ];
  app.kv.set("sync", { ...sync, queue: seeded });

  await check(++n, "sync queue refuses to surface a never-sync dataset as a pending bundle", async () => {
    const res = await api("/api/sync");
    const queue = res.body?.data?.queue ?? [];
    const leaked = queue.filter((item) => mentions(String(item.tables ?? ""), PII_DATASET));
    assert(
      leaked.length === 0,
      `never-sync dataset appears in the sync queue: ${JSON.stringify(leaked)}`,
    );
  });

  await check(++n, "USB bundle export writes only eligible datasets", async () => {
    const res = await api("/api/sync/export-usb", { method: "POST" });
    assert(res.status === 200, `POST /api/sync/export-usb returned ${res.status}`);
    const written = res.body?.data?.written;
    assert(typeof written === "number", `export response has no written count: ${JSON.stringify(res.body)}`);
    assert(
      written === 1,
      `wrote ${written} bundle(s); only 1 of the 2 queued bundles is eligible for sync`,
    );
  });

  console.log(`\nT0-LEGAL-NEVERSYNC: ${passed} passed, ${failed} failed out of ${passed + failed}`);
  console.log("========================================\n");
  await app.close();
  process.exit(failed > 0 ? 1 : 0);
}

try {
  await setup();
} catch (e) {
  console.log(`FAIL setup - probe harness could not be prepared: ${e.message}`);
  console.log("T0-LEGAL-NEVERSYNC: ERROR");
  await app.close().catch(() => {});
  process.exit(2);
}

run().catch(async (e) => {
  console.error("probe error:", e);
  await app.close().catch(() => {});
  process.exit(2);
});
