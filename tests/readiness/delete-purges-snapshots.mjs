#!/usr/bin/env node
/* Probe: T0-LEGAL-DELETE
   Claim: Deleting a user or a dataset on a node removes PII from tables, snapshots,
          sync queue and USB bundles not yet sent.
   Tier: 0 | Area: legal | applies_if: true | fix_policy: never | confidence: deterministic
   Run: node tests/readiness/delete-purges-snapshots.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR (harness could not be set up) */

import { createOutpostServer } from "../../apps/api/server.mjs";

// Fixture dataset tagged "PII · never sync" (packages/fixtures/src/tables.ts) and a
// throwaway user standing in for the "[FORMER RESEARCHER]" deletion target.
const DATASET = "raw.survey_responses";
const DATASET_TARGET = `dataset · ${DATASET}`;
const USER = "probe.former";
const USER_TARGET = `user · ${USER}`;
const PII_BUNDLE = "b-probe-pii"; // a queued bundle that still carries the dataset
const OTHER_BUNDLE = "b-probe-other"; // an unrelated non-PII bundle, already queued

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
  return { status: res.status, body, cookie: res.headers.get("set-cookie") ?? "" };
}
const send = (method, payload) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(payload),
});
const sendAdmin = (method, payload) => ({
  method,
  headers: { "content-type": "application/json", cookie: `outpost_session=${adminCookie}` },
  body: JSON.stringify(payload),
});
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
    await fn();
    ok(n, name);
  } catch (e) {
    fail(n, name, e.message);
  }
}
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

// ---------- setup ----------
let sessionCookie = "";
let adminCookie = "";
let preSnapshots = 0;
let preQueue = [];

async function setup() {
  const started = await app.listen(0);
  base = started.url;

  // Precondition: an admin session (delete-data is admin-only).
  const adminLogin = await api("/api/auth/login", send("POST", { username: "admin", password: "probe-pass" }));
  assert(adminLogin.status === 200, `admin login returned ${adminLogin.status}`);
  adminCookie = /outpost_session=([^;]+)/.exec(adminLogin.cookie)?.[1] ?? "";
  assert(adminCookie !== "", "admin login did not issue a session cookie");

  // Precondition: the PII dataset exists with snapshots.
  const tables = await api("/api/tables");
  assert(
    tables.status === 200 && Array.isArray(tables.body?.data),
    `GET /api/tables returned ${tables.status}`,
  );
  assert(
    tables.body.data.includes(DATASET),
    `fixture dataset ${DATASET} missing from the table catalog`,
  );
  const detail = await api(`/api/tables/${DATASET.replace(".", "/")}`);
  assert(detail.status === 200, `GET table detail returned ${detail.status}`);
  preSnapshots = detail.body?.data?.snapshots?.length ?? 0;
  assert(preSnapshots > 0, `${DATASET} has no snapshots to purge`);

  // Precondition: a user holding PII (display name) exists with a live session.
  const added = await api("/api/settings/users/new/add", sendAdmin("POST", {
    username: USER,
    displayName: "Former Researcher",
    role: "viewer",
  }));
  assert(added.status === 200, `create user returned ${added.status}`);
  const login = await api("/api/auth/login", send("POST", { username: USER, password: "probe-pass" }));
  assert(login.status === 200, `login returned ${login.status}`);
  sessionCookie = /outpost_session=([^;]+)/.exec(login.cookie)?.[1] ?? "";
  assert(sessionCookie !== "", "login did not issue a session cookie");
  const session = await api("/api/auth/session", { headers: { cookie: `outpost_session=${sessionCookie}` } });
  assert(
    session.body?.data?.session?.user?.username === USER,
    "fresh session does not resolve to the probe user",
  );

  // Precondition: one queued bundle carries the PII dataset, one is unrelated.
  const sync = app.kv.get("sync", {});
  preQueue = [
    {
      bundle: PII_BUNDLE,
      tables: `${DATASET} · snap 7`,
      sizeMb: 4,
      createdAt: new Date().toISOString(),
      destination: "main-campus",
      status: "queued",
    },
    {
      bundle: OTHER_BUNDLE,
      tables: "clean.join_weather · snap 41",
      sizeMb: 18,
      createdAt: new Date().toISOString(),
      destination: "main-campus",
      status: "queued",
    },
    ...(sync.queue ?? []),
  ];
  app.kv.set("sync", { ...sync, queue: preQueue });
}

// ---------- checks ----------
let n = 0;

async function run() {
  console.log("=== T0-LEGAL-DELETE: delete purges PII from tables, snapshots, queue and USB bundles ===\n");

  // --- dataset deletion ---
  let datasetDelete;
  await check(++n, `${DATASET} delete is accepted and logged as a purge`, async () => {
    datasetDelete = await api("/api/settings/delete-data", sendAdmin("DELETE", { target: DATASET_TARGET }));
    assert(datasetDelete.status === 200, `DELETE /api/settings/delete-data returned ${datasetDelete.status}`);
    assert(datasetDelete.body?.data?.ok === true, `body: ${JSON.stringify(datasetDelete.body)}`);
    assert(datasetDelete.body?.data?.purgeLogged === true, "purge was not logged");
  });

  await check(++n, "queued bundle carrying the deleted dataset leaves the sync queue", async () => {
    const sync = await api("/api/sync");
    const queue = sync.body?.data?.queue ?? [];
    const still = queue.find(
      (item) => item.bundle === PII_BUNDLE || String(item.tables ?? "").includes(DATASET),
    );
    assert(!still, `still queued: ${JSON.stringify(still)}`);
  });

  await check(++n, "USB bundle export writes nothing that carries the deleted dataset", async () => {
    const exported = await api("/api/sync/export-usb", { method: "POST" });
    assert(exported.status === 200, `export-usb returned ${exported.status}`);
    const sync = await api("/api/sync");
    const queue = sync.body?.data?.queue ?? [];
    const written = queue.filter(
      (item) => item.bundle === PII_BUNDLE || String(item.tables ?? "").includes(DATASET),
    );
    assert(
      written.length === 0,
      `unsent bundle(s) for ${DATASET} remain: ${JSON.stringify(written)}`,
    );
  });

  await check(++n, "purge is scoped to the target: an unrelated queued bundle survives", async () => {
    const sync = await api("/api/sync");
    const queue = sync.body?.data?.queue ?? [];
    assert(
      queue.some((item) => item.bundle === OTHER_BUNDLE),
      `unrelated bundle ${OTHER_BUNDLE} was purged (queue now: ${JSON.stringify(queue.map((i) => i.bundle))})`,
    );
  });

  await check(++n, `deleted dataset ${DATASET} is gone from the table catalog`, async () => {
    const list = await api("/api/tables");
    assert(Array.isArray(list.body?.data), `GET /api/tables returned ${list.status}`);
    assert(!list.body.data.includes(DATASET), `${DATASET} still listed`);
    const detail = await api(`/api/tables/${DATASET.replace(".", "/")}`);
    assert(detail.status === 404, `GET table detail still returns ${detail.status}`);
  });

  await check(++n, `deleted dataset ${DATASET} has no snapshots left`, async () => {
    const detail = await api(`/api/tables/${DATASET.replace(".", "/")}`);
    if (detail.status === 404) return;
    const left = detail.body?.data?.snapshots ?? [];
    assert(left.length === 0, `${left.length} of ${preSnapshots} snapshots still resolve`);
  });

  // --- user deletion ---
  await check(++n, `user ${USER} delete is accepted and logged as a purge`, async () => {
    const del = await api("/api/settings/delete-data", sendAdmin("DELETE", { target: USER_TARGET }));
    assert(del.status === 200, `DELETE /api/settings/delete-data returned ${del.status}`);
    assert(del.body?.data?.ok === true, `body: ${JSON.stringify(del.body)}`);
    assert(del.body?.data?.purgeLogged === true, "purge was not logged");
  });

  await check(++n, `deleted user ${USER} is gone from the users list`, async () => {
    const users = await api("/api/settings/users");
    const list = users.body?.data ?? [];
    const left = list.find((u) => u.username === USER);
    assert(!left, `user still listed: ${JSON.stringify(left)}`);
  });

  await check(++n, `deleted user ${USER} has no live session left`, async () => {
    const session = await api("/api/auth/session", {
      headers: { cookie: `outpost_session=${sessionCookie}` },
    });
    assert(
      session.body?.data?.session === null,
      `session still resolves: ${JSON.stringify(session.body?.data?.session)}`,
    );
  });

  console.log(`\nT0-LEGAL-DELETE: ${passed} passed, ${failed} failed out of ${passed + failed}`);
  console.log("========================================\n");
  await app.close();
  process.exit(failed > 0 ? 1 : 0);
}

try {
  await setup();
} catch (e) {
  console.log(`FAIL setup - probe harness could not be prepared: ${e.message}`);
  console.log("T0-LEGAL-DELETE: ERROR");
  await app.close().catch(() => {});
  process.exit(2);
}

run().catch(async (e) => {
  console.error("probe error:", e);
  await app.close().catch(() => {});
  process.exit(2);
});
