// Black-box contract tests for the Outpost Go backend. Run with:
//   node --test tests/api.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const backendDir = join(rootDir, "backend");
const binary = join(backendDir, "bin", "outpost");
execFileSync("go", ["build", "-o", binary, "./cmd/outpost"], { cwd: backendDir, stdio: "inherit" });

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

function startServer({ dbPath, siteDist, consoleDist, root }) {
  const child = spawn(binary, [
    "-addr", "127.0.0.1:0",
    "-db", dbPath,
    "-data-dir", join(root, "data"),
    "-site-dist", siteDist,
    "-console-dist", consoleDist,
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  let stdout = "";
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(reject, new Error(`backend did not start in time:\n${stdout}\n${stderr}`));
    }, 15000);
    const scan = () => {
      const match = `${stdout}\n${stderr}`.match(/listening on (http:\/\/[^\s]+)/);
      if (match) finish(resolve, { child, base: match[1] });
    };
    child.stdout.on("data", (chunk) => { stdout += chunk; scan(); });
    child.stderr.on("data", (chunk) => { stderr += chunk; scan(); });
    child.once("exit", (code, signal) => {
      finish(reject, new Error(`backend exited early (${code}/${signal}):\n${stdout}\n${stderr}`));
    });
  });
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    const timer = setTimeout(() => { child.kill("SIGKILL"); }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

async function withServer(fn, options = {}) {
  const root = mkdtempSync(join(tmpdir(), "outpost-api-test-"));
  const dirs = makeStaticDirs(root);
  const dbPath = options.dbPath ?? join(root, "outpost.db");
  const { child, base } = await startServer({
    dbPath,
    siteDist: dirs.siteDist,
    consoleDist: dirs.consoleDist,
    root,
  });
  try {
    await fn({ base, root, ...dirs });
  } finally {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  }
}

async function request(base, method, path, options = {}) {
  const headers = {};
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

async function waitForRun(base, runId) {
  for (let i = 0; i < 300; i += 1) {
    const run = await request(base, "GET", `/api/runs/${runId}`);
    if (["passed", "failed", "cancelled"].includes(run.body.data.status)) return run.body.data;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`run ${runId} did not finish`);
}

async function waitForConsoleRun(base, runId) {
  for (let i = 0; i < 100; i += 1) {
    const overview = await request(base, "GET", "/api/overview");
    if (overview.body.data.runs[0]?.id === runId) return overview.body.data.runs[0];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`console did not record run ${runId}`);
}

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
      body: { username: "admin", password: "anything" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.ok, true);
    assert.equal(res.body.data.user.username, "admin");
    const cookie = cookieFrom(res);
    assert.match(cookie, /^outpost_session=/);
    const session = await request(base, "GET", "/api/auth/session", { cookie });
    assert.equal(session.body.data.session.user.username, "admin");
  });
});

test("logout clears the session cookie", async () => {
  await withServer(async ({ base }) => {
    const login = await request(base, "POST", "/api/auth/login", {
      body: { username: "admin", password: "anything" },
    });
    const cookie = cookieFrom(login);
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
    const codeRes = await request(base, "GET", "/api/auth/reset-code");
    assert.equal(codeRes.body.data.code, "Q7K-2M9");
    const first = await request(base, "POST", "/api/auth/reset", {
      body: { code: "Q7K-2M9", password: "new-password" },
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.data.ok, true);
    const second = await request(base, "POST", "/api/auth/reset", {
      body: { code: "Q7K-2M9", password: "new-password" },
    });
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
    const run = await request(base, "POST", "/api/pipelines/nightly_weather_join/run", { body: {} });
    assert.equal(run.status, 200);
    assert.equal(run.body.data.ok, true);
    assert.equal(run.body.data.pipeline, "nightly_weather_join");
    assert.ok(run.body.data.run_id);
    const finished = await waitForRun(base, run.body.data.run_id);
    assert.equal(finished.status, "passed");
    const detail = await request(base, "GET", "/api/pipelines/nightly_weather_join");
    assert.equal(detail.body.data.lastRun.status, "passed");
    const entry = await waitForConsoleRun(base, run.body.data.run_id);
    assert.equal(entry.trigger, "manual");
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
    const list = await request(base, "GET", "/api/settings/modules");
    const notebooks = list.body.data.find((m) => m.id === "notebooks");
    assert.equal(notebooks.enabled, true);
    const off = await request(base, "PATCH", "/api/settings/modules/notebooks", {
      body: { enabled: false },
    });
    assert.equal(off.body.data.enabled, false);
    const core = list.body.data.find((m) => m.id === "core");
    const always = await request(base, "PATCH", "/api/settings/modules/core", {
      body: { enabled: false },
    });
    assert.equal(always.body.data.enabled, core.enabled);
    assert.equal(
      (await request(base, "PATCH", "/api/settings/modules/nope", { body: { enabled: true } })).status,
      404,
    );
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
  await withServer(async ({ base }) => {
    const created = await request(base, "POST", "/api/settings/api-tokens", {
      body: { name: "cli", scopes: ["read"] },
    });
    assert.equal(created.status, 200);
    assert.equal(created.body.data.name, "cli");
    assert.ok(created.body.data.secret);
    const id = created.body.data.id;
    const list = await request(base, "GET", "/api/settings/api-tokens");
    assert.equal(list.body.data[0].id, id);
    const revoked = await request(base, "POST", `/api/settings/api-tokens/${id}/revoke`);
    assert.equal(revoked.body.data.revoked, true);
    assert.equal((await request(base, "POST", "/api/settings/api-tokens/nope/revoke")).status, 404);
  });
});

test("users list and reset code issuance", async () => {
  await withServer(async ({ base }) => {
    const users = await request(base, "GET", "/api/settings/users");
    assert.equal(users.status, 200);
    assert.equal(users.body.data.find((u) => u.username === "admin") !== undefined, true);
    const code = await request(base, "POST", "/api/settings/users/admin/reset-code");
    assert.equal(code.status, 200);
    assert.equal(code.body.data.code, "Q7K-2M9");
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
    const pw = await request(base, "POST", "/api/settings/password", { body: {} });
    assert.match(pw.body.data.message, /Password changed/);
    const del = await request(base, "DELETE", "/api/settings/delete-data", { body: { target: "raw" } });
    assert.equal(del.body.data.deleted, "raw");
    const sync = await request(base, "GET", "/api/sync");
    assert.equal(sync.body.data.queue.length, 0);
    const diag = await request(base, "GET", "/api/diagnostics");
    assert.equal(diag.body.data.node, "field-station-01");
    assert.match(diag.body.data.note, /never table data/);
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
        const login = await request(base, "POST", "/api/auth/login", {
          body: { username: "admin", password: "anything" },
        });
        cookie = cookieFrom(login);
        await request(base, "PATCH", "/api/settings/modules/notebooks", { body: { enabled: false } });
        await request(base, "POST", "/api/settings/api-tokens", { body: { name: "persist" } });
        await request(base, "POST", "/api/welcome/block/done");
        const run = await request(base, "POST", "/api/pipelines/nightly_weather_join/run", { body: {} });
        await waitForRun(base, run.body.data.run_id);
        await waitForConsoleRun(base, run.body.data.run_id);
      },
      { dbPath },
    );
    await withServer(
      async ({ base }) => {
        const session = await request(base, "GET", "/api/auth/session", { cookie });
        assert.equal(session.body.data.session.user.username, "admin");
        const modules = await request(base, "GET", "/api/settings/modules");
        assert.equal(modules.body.data.find((m) => m.id === "notebooks").enabled, false);
        const tokens = await request(base, "GET", "/api/settings/api-tokens");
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
