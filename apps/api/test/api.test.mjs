// Contract tests for the Outpost local API. Run with:
//   node --test apps/api/test/*.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOutpostServer } from "../server.mjs";

function makeStaticDirs(root) {
  const site = join(root, "site");
  const consoleDir = join(root, "console");
  mkdirSync(join(site, "docs", "install"), { recursive: true });
  mkdirSync(join(consoleDir, "assets"), { recursive: true });
  writeFileSync(join(site, "index.html"), "<!doctype html><title>Outpost site</title><h1>Site home</h1>");
  writeFileSync(join(site, "404.html"), "<!doctype html><title>Missing</title><h1>Site 404</h1>");
  writeFileSync(join(site, "docs", "install", "index.html"), "<h1>Install docs</h1>");
  writeFileSync(join(consoleDir, "index.html"), "<!doctype html><title>Outpost console</title><div id=\"root\"></div>");
  writeFileSync(join(consoleDir, "assets", "app.js"), "console.log('console asset')");
  return { siteDist: site, consoleDist: consoleDir };
}

async function withServer(fn, options = {}) {
  const root = mkdtempSync(join(tmpdir(), "outpost-api-test-"));
  const dirs = makeStaticDirs(root);
  const app = createOutpostServer({
    dbPath: options.dbPath ?? join(root, "outpost.db"),
    siteDist: dirs.siteDist,
    consoleDist: dirs.consoleDist,
    // Seeded fixture accounts are sample data: the tests give them a known password.
    demoPassword: "test-pass",
  });
  const addr = await app.listen(0);
  try {
    await fn({ base: addr.url, app, root, ...dirs });
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
}

async function request(base, method, path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.cookie) headers.cookie = options.cookie;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers, text };
}

function cookieFrom(res) {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

const DEMO_PASSWORD = "test-pass";

async function loginAdminWith(base, password) {
  const res = await request(base, "POST", "/api/auth/login", {
    body: { username: "admin", password },
  });
  assert.equal(res.status, 200);
  return cookieFrom(res);
}

const loginAdmin = (base) => loginAdminWith(base, DEMO_PASSWORD);

test("healthz returns ok without auth", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "GET", "/api/healthz");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  });
});

test("session starts empty and firstBoot false", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "GET", "/api/auth/session");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { session: null, firstBoot: false });
  });
});

test("login rejects unknown users and locks after five attempts", async () => {
  await withServer(async ({ base }) => {
    for (let i = 0; i < 5; i++) {
      const res = await request(base, "POST", "/api/auth/login", {
        body: { username: "nobody", password: "x" },
      });
      assert.equal(res.status, 401);
      assert.equal(res.body.error, "invalid_credentials");
    }
    const locked = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: "x" },
    });
    assert.equal(locked.status, 423);
    assert.equal(locked.body.error, "locked_out");
  });
});

test("login username 'locked' returns 423", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "POST", "/api/auth/login", {
      body: { username: "locked", password: "x" },
    });
    assert.equal(res.status, 423);
    assert.equal(res.body.message.includes("Too many attempts"), true);
  });
});

test("login succeeds, sets cookie and session returns the user", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: DEMO_PASSWORD },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.ok, true);
    assert.equal(res.body.data.user.username, "admin");
    assert.equal("passwordHash" in res.body.data.user, false);
    const cookie = cookieFrom(res);
    assert.match(cookie, /^outpost_session=/);
    const session = await request(base, "GET", "/api/auth/session", { cookie });
    assert.equal(session.body.data.session.user.username, "admin");
    assert.equal("passwordHash" in session.body.data.session.user, false);
  });
});

test("login rejects a wrong password", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: "not-the-password" },
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "invalid_credentials");
    assert.equal(res.headers.get("set-cookie"), null);
  });
});

test("logout clears the session cookie", async () => {
  await withServer(async ({ base }) => {
    const login = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: DEMO_PASSWORD },
    });
    const cookie = cookieFrom(login);
    assert.match(cookie, /^outpost_session=/);
    const out = await request(base, "POST", "/api/auth/logout", { cookie });
    assert.equal(out.status, 200);
    assert.equal(out.body.data.ok, true);
    assert.match(out.headers.get("set-cookie") ?? "", /Max-Age=0/);
    const session = await request(base, "GET", "/api/auth/session", { cookie });
    assert.equal(session.body.data.session, null);
  });
});

test("reset code works once then fails", async () => {
  await withServer(async ({ base }) => {
    const published = await request(base, "GET", "/api/auth/reset-code");
    assert.equal(published.body.data.code, "Q7K-2M9");
    // The fixture code is past its expiry, so it cannot be redeemed.
    const expired = await request(base, "POST", "/api/auth/reset", {
      body: { username: "research.assistant", code: "Q7K-2M9", newPassword: "x", confirm: "x" },
    });
    assert.equal(expired.status, 400);
    assert.equal(expired.body.error, "invalid_code");
    // A freshly issued code resets the password exactly once.
    const issued = await request(base, "POST", "/api/settings/users/ana/reset-code", {
      body: { username: "ana" },
    });
    assert.equal(issued.status, 200);
    const code = issued.body.data.code;
    assert.match(code, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    assert.notEqual(code, "Q7K-2M9");
    const reset = {
      body: { username: "ana", code, newPassword: "new-password", confirm: "new-password" },
    };
    const first = await request(base, "POST", "/api/auth/reset", reset);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.ok, true);
    const second = await request(base, "POST", "/api/auth/reset", reset);
    assert.equal(second.status, 400);
    assert.equal(second.body.error, "invalid_code");
  });
});

test("first-boot validates input and creates an admin session", async () => {
  await withServer(async ({ base }) => {
    const bad = await request(base, "POST", "/api/auth/first-boot", {
      body: { username: "root", password: "a", confirm: "b" },
    });
    assert.equal(bad.status, 400);
    const good = await request(base, "POST", "/api/auth/first-boot", {
      body: { username: "root", password: "a", confirm: "a" },
    });
    assert.equal(good.status, 200);
    assert.equal(good.body.data.redirect, "/welcome");
    assert.equal(good.body.data.user.role, "admin");
    const cookie = cookieFrom(good);
    const session = await request(base, "GET", "/api/auth/session", { cookie });
    assert.equal(session.body.data.session.user.username, "root");
  });
});

test("meta exposes node identity", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "GET", "/api/meta");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.nodeName, "field-station-01");
    assert.equal(typeof res.body.data.productName, "string");
  });
});

test("overview returns timeline, attention and freshness", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "GET", "/api/overview");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.runs.length > 5, true);
    assert.equal(res.body.data.recentRuns.length, 8);
    assert.equal(res.body.data.attention.length > 0, true);
    assert.equal(res.body.data.freshness.length > 0, true);
  });
});

test("pipelines list returns summaries and detail returns cells", async () => {
  await withServer(async ({ base }) => {
    const list = await request(base, "GET", "/api/pipelines");
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 3);
    assert.equal(list.body.data[0].cells, undefined);
    assert.ok(list.body.data[0].id);
    const detail = await request(base, "GET", "/api/pipelines/highland_crop_survey");
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.cells.length > 0, true);
    assert.equal(detail.body.data.lineage.nodes.length > 0, true);
    const missing = await request(base, "GET", "/api/pipelines/missing");
    assert.equal(missing.status, 404);
  });
});

test("pipeline run records a run and updates lastRun", async () => {
  await withServer(async ({ base }) => {
    const run = await request(base, "POST", "/api/pipelines/highland_crop_survey/run", { body: {} });
    assert.equal(run.status, 200);
    assert.equal(run.body.data.ok, true);
    assert.equal(run.body.data.pipeline, "highland_crop_survey");
    assert.ok(run.body.data.run_id);
    const detail = await request(base, "GET", "/api/pipelines/highland_crop_survey");
    assert.equal(detail.body.data.lastRun.status, "passed");
    const overview = await request(base, "GET", "/api/overview");
    assert.equal(overview.body.data.runs[0].id, run.body.data.run_id);
    const missing = await request(base, "POST", "/api/pipelines/missing/run", { body: {} });
    assert.equal(missing.status, 404);
  });
});

test("pipeline ask answers known topics and falls back", async () => {
  await withServer(async ({ base }) => {
    const stale = await request(base, "POST", "/api/pipelines/ask", {
      body: { question: "Why is it stale?", pipelineId: "highland_crop_survey" },
    });
    assert.equal(stale.status, 200);
    assert.match(stale.body.data.answer, /stale/i);
    const tests = await request(base, "POST", "/api/pipelines/ask", {
      body: { question: "How do tests fail?" },
    });
    assert.match(tests.body.data.answer, /@test/);
    const fallback = await request(base, "POST", "/api/pipelines/ask", {
      body: { question: "hello" },
    });
    assert.match(fallback.body.data.answer, /only answer questions/);
  });
});

test("notebooks list, detail, 404 and run", async () => {
  await withServer(async ({ base }) => {
    const list = await request(base, "GET", "/api/notebooks");
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length > 0, true);
    assert.equal(list.body.data[0].cellCount > 0, true);
    assert.equal(list.body.data[0].cells, undefined);
    const id = list.body.data[0].id;
    const detail = await request(base, "GET", `/api/notebooks/${id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.cells.length > 0, true);
    const run = await request(base, "POST", `/api/notebooks/${id}/run`, { body: { cellId: "c1" } });
    assert.equal(run.status, 200);
    assert.equal(run.body.data.cellId, "c1");
    assert.equal((await request(base, "GET", "/api/notebooks/missing")).status, 404);
    assert.equal((await request(base, "POST", "/api/notebooks/missing/run", { body: {} })).status, 404);
  });
});

test("tables catalog, list, detail, export and 404", async () => {
  await withServer(async ({ base }) => {
    const catalog = await request(base, "GET", "/api/tables/catalog");
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.data.length > 0, true);
    const list = await request(base, "GET", "/api/tables");
    assert.equal(list.body.data.includes("clean.join_weather"), true);
    const detail = await request(base, "GET", "/api/tables/clean/join_weather");
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.fqName, "clean.join_weather");
    assert.equal(detail.body.data.schema.length > 0, true);
    const exp = await request(base, "POST", "/api/tables/clean/join_weather/export", { body: {} });
    assert.equal(exp.body.data.ok, true);
    assert.equal((await request(base, "GET", "/api/tables/clean/nope")).status, 404);
    assert.equal((await request(base, "POST", "/api/tables/clean/nope/export", { body: {} })).status, 404);
  });
});

test("sync get, retry increments and export reports queued bundles", async () => {
  await withServer(async ({ base }) => {
    const first = await request(base, "GET", "/api/sync");
    assert.equal(first.body.data.retries, 0);
    assert.equal(first.body.data.queue.length > 0, true);
    const retry = await request(base, "POST", "/api/sync/retry");
    assert.equal(retry.body.data.status, "No link. Retrying");
    const second = await request(base, "GET", "/api/sync");
    assert.equal(second.body.data.retries, 1);
    const exp = await request(base, "POST", "/api/sync/export-usb");
    assert.equal(exp.body.data.written, first.body.data.queue.length);
  });
});

test("modules list, toggle, always-on and 404", async () => {
  await withServer(async ({ base }) => {
    const cookie = await loginAdmin(base);
    const list = await request(base, "GET", "/api/settings/modules");
    const notebooks = list.body.data.find((m) => m.id === "notebooks");
    assert.equal(notebooks.enabled, true);
    const off = await request(base, "PATCH", "/api/settings/modules/notebooks", {
      cookie,
      body: { enabled: false },
    });
    assert.equal(off.body.data.enabled, false);
    const core = list.body.data.find((m) => m.id === "core");
    const always = await request(base, "PATCH", "/api/settings/modules/core", {
      cookie,
      body: { enabled: false },
    });
    assert.equal(always.body.data.enabled, core.enabled);
    assert.equal(
      (await request(base, "PATCH", "/api/settings/modules/nope", { cookie, body: { enabled: true } })).status,
      404,
    );
    // Settings mutations require an admin session.
    assert.equal((await request(base, "PATCH", "/api/settings/modules/core", { body: { enabled: false } })).status, 401);
  });
});

test("system and backups return fixture settings", async () => {
  await withServer(async ({ base }) => {
    const sys = await request(base, "GET", "/api/settings/system");
    assert.equal(sys.status, 200);
    assert.ok(sys.body.data.version);
    assert.ok(sys.body.data.storage);
    const backups = await request(base, "GET", "/api/settings/backups");
    assert.equal(backups.status, 200);
    assert.ok(backups.body.data.target);
  });
});

test("api tokens create with one-time secret and revoke", async () => {
  await withServer(async ({ base, app }) => {
    const cookie = await loginAdmin(base);
    const created = await request(base, "POST", "/api/settings/api-tokens", {
      cookie,
      body: { name: "cli", scopes: ["read"] },
    });
    assert.equal(created.status, 200);
    assert.equal(created.body.data.name, "cli");
    assert.ok(created.body.data.secret);
    assert.match(created.body.data.secret, /^[!-~]+$/);
    const id = created.body.data.id;
    const list = await request(base, "GET", "/api/settings/api-tokens", { cookie });
    assert.equal(list.body.data[0].id, id);
    assert.equal("secret" in list.body.data[0], false);
    // The plaintext secret is never persisted.
    assert.equal(JSON.stringify(app.kv.get("apiTokens", [])).includes(created.body.data.secret), false);
    const revoked = await request(base, "POST", `/api/settings/api-tokens/${id}/revoke`, { cookie });
    assert.equal(revoked.body.data.revoked, true);
    assert.equal("secret" in revoked.body.data, false);
    // A revoked token no longer authenticates.
    const used = await request(base, "GET", "/api/pipelines", {
      headers: { authorization: `Bearer ${created.body.data.secret}` },
    });
    assert.equal(used.status, 401);
    assert.equal((await request(base, "POST", "/api/settings/api-tokens/nope/revoke", { cookie })).status, 404);
    // Token management is admin-only.
    assert.equal((await request(base, "GET", "/api/settings/api-tokens")).status, 401);
  });
});

test("users list and reset code issuance", async () => {
  await withServer(async ({ base }) => {
    const users = await request(base, "GET", "/api/settings/users");
    assert.equal(users.status, 200);
    assert.equal(users.body.data.find((u) => u.username === "admin") !== undefined, true);
    assert.equal(users.body.data.some((u) => "passwordHash" in u), false);
    const code = await request(base, "POST", "/api/settings/users/admin/reset-code");
    assert.equal(code.status, 200);
    assert.match(code.body.data.code, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    assert.equal((await request(base, "POST", "/api/settings/users/nobody/reset-code")).status, 404);
  });
});

test("error log returns local entries", async () => {
  await withServer(async ({ base }) => {
    const res = await request(base, "GET", "/api/settings/error-log");
    assert.equal(res.status, 200);
    assert.equal(Array.isArray(res.body.data), true);
  });
});

test("welcome steps reflect completed setup and persist done marks", async () => {
  await withServer(async ({ base }) => {
    const before = await request(base, "GET", "/api/welcome");
    assert.equal(before.body.data.steps[0].done, true);
    assert.equal(before.body.data.steps.find((s) => s.id === "block").done, false);
    const done = await request(base, "POST", "/api/welcome/block/done");
    assert.equal(done.body.data.ok, true);
    const after = await request(base, "GET", "/api/welcome");
    assert.equal(after.body.data.steps.find((s) => s.id === "block").done, true);
  });
});

test("password change, delete data and diagnostics respond", async () => {
  await withServer(async ({ base }) => {
    // Changing a password needs a session and signs that account out.
    assert.equal((await request(base, "POST", "/api/settings/password", { body: {} })).status, 401);
    const cookie = await loginAdmin(base);
    const pw = await request(base, "POST", "/api/settings/password", {
      cookie,
      body: { password: "new-pass", confirm: "new-pass" },
    });
    assert.match(pw.body.data.message, /Password changed/);
    const old = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: DEMO_PASSWORD },
    });
    assert.equal(old.status, 401);
    const fresh = await loginAdminWith(base, "new-pass");
    const del = await request(base, "DELETE", "/api/settings/delete-data", {
      cookie: fresh,
      body: { target: "raw" },
    });
    assert.equal(del.body.data.deleted, "raw");
    assert.equal(del.body.data.purgeLogged, true);
    // Deleting the raw namespace purges raw datasets and their queued bundles, not clean ones.
    const sync = await request(base, "GET", "/api/sync");
    assert.deepEqual(sync.body.data.queue.map((i) => i.bundle), ["b-0043"]);
    const tables = await request(base, "GET", "/api/tables");
    assert.equal(tables.body.data.some((fq) => fq.startsWith("raw.")), false);
    const diag = await request(base, "GET", "/api/diagnostics");
    assert.equal(diag.body.data.node, "field-station-01");
    assert.match(diag.body.data.note, /never table data/);
  });
});

test("delete dataset purges tables, snapshots and queued bundles for that target only", async () => {
  await withServer(async ({ base, app }) => {
    const sync = app.kv.get("sync", {});
    app.kv.set("sync", {
      ...sync,
      queue: [
        {
          bundle: "b-pii",
          tables: "raw.survey_responses · snap 7",
          sizeMb: 4,
          createdAt: new Date().toISOString(),
          destination: "main-campus",
          status: "queued",
        },
        {
          bundle: "b-clean",
          tables: "clean.join_weather · snap 41",
          sizeMb: 18,
          createdAt: new Date().toISOString(),
          destination: "main-campus",
          status: "queued",
        },
      ],
    });
    const del = await request(base, "DELETE", "/api/settings/delete-data", {
      cookie: await loginAdmin(base),
      body: { target: "dataset · raw.survey_responses" },
    });
    assert.equal(del.status, 200);
    assert.equal(del.body.data.purgeLogged, true);
    const list = await request(base, "GET", "/api/tables");
    assert.equal(list.body.data.includes("raw.survey_responses"), false);
    assert.equal((await request(base, "GET", "/api/tables/raw/survey_responses")).status, 404);
    const after = await request(base, "GET", "/api/sync");
    assert.deepEqual(after.body.data.queue.map((i) => i.bundle), ["b-clean"]);
    const exported = await request(base, "POST", "/api/sync/export-usb");
    assert.equal(exported.body.data.written, 1);
    const purges = app.kv.get("purges", []);
    assert.equal(purges.length, 1);
  });
});

test("delete user removes the account and ends its sessions", async () => {
  await withServer(async ({ base }) => {
    const cookie = await loginAdmin(base);
    await request(base, "POST", "/api/settings/users/new/add", {
      cookie,
      body: { username: "former", displayName: "Former Researcher", role: "viewer" },
    });
    const login = await request(base, "POST", "/api/auth/login", {
      body: { username: "former", password: DEMO_PASSWORD },
    });
    assert.equal(login.status, 200);
    const formerCookie = cookieFrom(login);
    const before = await request(base, "GET", "/api/auth/session", { cookie: formerCookie });
    assert.equal(before.body.data.session.user.username, "former");
    const del = await request(base, "DELETE", "/api/settings/delete-data", {
      cookie,
      body: { target: "user · former" },
    });
    assert.equal(del.status, 200);
    assert.equal(del.body.data.purgeLogged, true);
    const users = await request(base, "GET", "/api/settings/users");
    assert.equal(users.body.data.some((u) => u.username === "former"), false);
    const after = await request(base, "GET", "/api/auth/session", { cookie: formerCookie });
    assert.equal(after.body.data.session, null);
  });
});

test("never-sync datasets stay out of the queue and USB export", async () => {
  await withServer(async ({ base, app }) => {
    const sync = await request(base, "GET", "/api/sync");
    const entries = sync.body.data.neverSynced;
    assert.equal(entries.some((e) => e.table === "raw.survey_responses"), true);
    assert.equal(entries.every((e) => /never[- ]?sync/i.test(e.tag) && /never[- ]?sync/i.test(e.reason)), true);

    const stored = app.kv.get("sync", {});
    app.kv.set("sync", {
      ...stored,
      queue: [
        {
          bundle: "b-pii",
          tables: "raw.survey_responses · snap 7",
          sizeMb: 4,
          createdAt: new Date().toISOString(),
          destination: "main-campus",
          status: "queued",
        },
        {
          bundle: "b-clean",
          tables: "clean.join_weather · snap 41",
          sizeMb: 18,
          createdAt: new Date().toISOString(),
          destination: "main-campus",
          status: "queued",
        },
      ],
    });
    const filtered = await request(base, "GET", "/api/sync");
    assert.deepEqual(filtered.body.data.queue.map((i) => i.bundle), ["b-clean"]);
    const exported = await request(base, "POST", "/api/sync/export-usb");
    assert.equal(exported.body.data.written, 1);
    // The never-sync bundle is dropped from the stored queue, not written.
    const kept = app.kv.get("sync", {}).queue.map((i) => i.bundle);
    assert.deepEqual(kept, ["b-clean"]);
  });
});

test("unknown API routes 404 and invalid JSON returns 400", async () => {
  await withServer(async ({ base }) => {
    const unknown = await request(base, "GET", "/api/v1/nope");
    assert.equal(unknown.status, 404);
    const res = await fetch(`${base}/api/pipelines/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(res.status, 400);
  });
});

test("static host serves site, assets, console SPA fallback and 404", async () => {
  await withServer(async ({ base }) => {
    const home = await request(base, "GET", "/");
    assert.equal(home.status, 200);
    assert.match(home.text, /Site home/);
    const docs = await request(base, "GET", "/docs/install/");
    assert.match(docs.text, /Install docs/);
    const consoleRoute = await request(base, "GET", "/pipelines/highland_crop_survey");
    assert.equal(consoleRoute.status, 200);
    assert.match(consoleRoute.text, /Outpost console/);
    const asset = await request(base, "GET", "/assets/app.js");
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type") ?? "", /javascript/);
    const missing = await request(base, "GET", "/definitely-missing");
    assert.equal(missing.status, 404);
    assert.match(missing.text, /Site 404/);
  });
});

test("state persists across an API restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "outpost-api-persist-"));
  const dbPath = join(root, "outpost.db");
  try {
    let cookie;
    await withServer(
      async ({ base }) => {
        cookie = await loginAdmin(base);
        await request(base, "PATCH", "/api/settings/modules/notebooks", { cookie, body: { enabled: false } });
        await request(base, "POST", "/api/settings/api-tokens", { cookie, body: { name: "persist" } });
        await request(base, "POST", "/api/welcome/block/done");
        await request(base, "POST", "/api/pipelines/highland_crop_survey/run", { body: {} });
      },
      { dbPath },
    );
    await withServer(
      async ({ base }) => {
        const session = await request(base, "GET", "/api/auth/session", { cookie });
        assert.equal(session.body.data.session.user.username, "admin");
        const modules = await request(base, "GET", "/api/settings/modules");
        assert.equal(modules.body.data.find((m) => m.id === "notebooks").enabled, false);
        const tokens = await request(base, "GET", "/api/settings/api-tokens", { cookie });
        assert.equal(tokens.body.data[0].name, "persist");
        const welcome = await request(base, "GET", "/api/welcome");
        assert.equal(welcome.body.data.steps.find((s) => s.id === "block").done, true);
        const overview = await request(base, "GET", "/api/overview");
        assert.equal(overview.body.data.runs[0].trigger, "manual");
      },
      { dbPath },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
