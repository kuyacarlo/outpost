#!/usr/bin/env node
// Outpost local API + static host. Node built-ins only (node:http, node:sqlite).

import { createServer as createHttpServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { dirname, join, resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(__dirname, "../../packages/fixtures/src");

// Node strips TypeScript types natively; this hook maps the fixtures' `.js`
// import specifiers to their `.ts` sources when the API imports them directly.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL &&
      context.parentURL.startsWith("file://") &&
      context.parentURL.includes("/packages/fixtures/src/") &&
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      specifier.endsWith(".js")
    ) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const fx = await import(pathToFileURL(join(FIXTURES_DIR, "index.ts")).href);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const nowIso = () => new Date().toISOString();
const COOKIE = "outpost_session";

const NEVER_SYNC_TAG = /never[- ]?sync/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Token match so "crop_survey_forms" does not match a bundle that only says "crop_survey".
const mentionsTable = (text, name) =>
  new RegExp(`(^|[^\\w.])${escapeRe(name)}([^\\w.]|$)`).test(text);

// A never-sync dataset is matched by its fully-qualified name or its bare table name.
function neverSyncNames(policy) {
  const names = new Set();
  for (const entry of policy) {
    const fq = String(entry.table ?? "").trim();
    if (!fq) continue;
    names.add(fq);
    const bare = fq.split(".").pop();
    if (bare && bare !== fq) names.add(bare);
  }
  return names;
}

const mentionsAnyTable = (text, names) => {
  for (const name of names) if (mentionsTable(text, name)) return true;
  return false;
};

// Delete targets look like "dataset · raw.survey_responses", "user · ana", or a bare namespace.
function parsePurgeTarget(target) {
  const raw = String(target ?? "").trim();
  const idx = raw.indexOf("·");
  if (idx < 0) return { kind: "", value: raw };
  return { kind: raw.slice(0, idx).trim().toLowerCase(), value: raw.slice(idx + 1).trim() };
}

const DEFAULT_WELCOME_STEPS = [
  {
    id: "admin",
    title: "Create the admin account",
    detail: "Done on first boot.",
    done: true,
    href: "/settings/account",
    linkLabel: "Open settings",
  },
  {
    id: "source",
    title: "Connect a survey form source",
    detail: "Point the node at your form server or drop an export file.",
    done: false,
    href: "/pipelines",
    linkLabel: "Open pipelines",
  },
  {
    id: "block",
    title: "Write your first block",
    detail: "A SQL or Python file that cleans one table.",
    done: false,
    href: "/pipelines",
    linkLabel: "Open pipelines",
  },
  {
    id: "sync-target",
    title: "Add a hub or a USB drive",
    detail: "Where snapshots go when a link appears.",
    done: false,
    href: "/sync",
    linkLabel: "Open sync",
  },
  {
    id: "backups",
    title: "Set up backups",
    detail: "Pick a drive and run a restore test.",
    done: false,
    href: "/settings/backups",
    linkLabel: "Open backups",
  },
];

function openStore(dbPath) {
  if (dbPath && dbPath !== ":memory:") {
    mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath && dbPath !== ":memory:" ? resolve(dbPath) : ":memory:");
  db.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const select = db.prepare("SELECT value FROM kv WHERE key = ?");
  const upsert = db.prepare(
    "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  );
  const remove = db.prepare("DELETE FROM kv WHERE key = ?");
  return {
    db,
    has(key) {
      return Boolean(select.get(key));
    },
    get(key, fallback) {
      const row = select.get(key);
      if (!row) {
        if (fallback !== undefined) this.set(key, fallback);
        return clone(fallback);
      }
      return JSON.parse(row.value);
    },
    set(key, value) {
      upsert.run(key, JSON.stringify(value));
    },
    delete(key) {
      remove.run(key);
    },
    close() {
      db.close();
    },
  };
}

function seedDefaults(kv) {
  const defaults = {
    users: fx.auth.users,
    sessions: [],
    auth: { failedAttempts: 0, lockedUntil: 0, resetCodeUsed: false, adminCreated: false },
    pipelines: fx.pipelines.pipelines,
    notebooks: fx.notebooks.notebooks,
    tables: fx.tables.tables,
    catalog: fx.tables.catalogTree,
    runs: fx.overview.runTimeline,
    modules: fx.settings.modules,
    apiTokens: fx.settings.apiTokens,
    errorLog: fx.settings.errorLog,
    sync: {
      targets: fx.sync.syncTargets,
      queue: fx.sync.syncQueue,
      history: fx.sync.syncHistory,
      neverSynced: fx.sync.neverSynced,
      retries: 0,
    },
    welcomeDone: [],
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (!kv.has(key)) kv.set(key, value);
  }
}

function parseCookies(req) {
  const raw = req.headers.cookie ?? "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new HttpError(413, "Payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, "Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    ...headers,
  });
  res.end(payload);
}

const sendData = (res, value, status = 200, headers = {}) => sendJson(res, status, { data: value }, headers);
const sendError = (res, status, message, extra = {}) => sendJson(res, status, { message, ...extra });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
};

const CONSOLE_PREFIXES = [
  "/overview",
  "/pipelines",
  "/tables",
  "/notebooks",
  "/sync",
  "/settings",
  "/login",
  "/welcome",
  "/500",
  "/404",
];

function isConsoleRoute(pathname) {
  return CONSOLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function tryFile(baseDir, pathname) {
  if (!baseDir) return null;
  const base = resolve(baseDir);
  let rel = pathname === "/" ? "/index.html" : pathname;
  if (rel.endsWith("/")) rel += "index.html";
  const target = resolve(base, `.${rel}`);
  if (target !== base && !target.startsWith(base + sep)) return null;
  try {
    if (existsSync(target) && statSync(target).isFile()) return target;
    if (existsSync(target) && statSync(target).isDirectory()) {
      const index = join(target, "index.html");
      if (existsSync(index)) return index;
    }
  } catch {
    return null;
  }
  return null;
}

function serveFile(res, file, method, status = 200) {
  const body = readFileSync(file);
  const ext = extname(file).toLowerCase();
  res.writeHead(status, {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "content-length": body.length,
    "cache-control": ext === ".html" ? "no-store" : "public, max-age=3600",
  });
  if (method === "HEAD") res.end();
  else res.end(body);
}

export function createOutpostServer(options = {}) {
  const dbPath = options.dbPath ?? resolve(__dirname, "../../data/outpost.db");
  const siteDist = options.siteDist ?? resolve(__dirname, "../../apps/site/dist");
  const consoleDist = options.consoleDist ?? resolve(__dirname, "../../apps/console/dist");
  const kv = openStore(dbPath);
  seedDefaults(kv);
  let runCounter = 0;

  const sessions = () => kv.get("sessions", []);
  const findUser = (id) => kv.get("users", []).find((u) => u.id === id) ?? null;

  // Never-sync policy = declared entries plus every catalog table tagged never-sync.
  function neverSyncedPolicy() {
    const sync = kv.get("sync", {});
    const listed = Array.isArray(sync.neverSynced) ? sync.neverSynced : [];
    const known = new Set(listed.map((e) => e.table));
    const derived = [];
    for (const [fq, table] of Object.entries(kv.get("tables", {}))) {
      if (known.has(fq)) continue;
      const tag = (table.tags ?? []).find((t) => NEVER_SYNC_TAG.test(t));
      if (tag) derived.push({ table: fq, reason: tag, tag });
    }
    return [...listed, ...derived];
  }

  // Remove a dataset (or namespace) from tables, catalog, never-sync policy and unsent bundles.
  function purgeTables(fqs) {
    const targets = [...new Set(fqs.filter(Boolean))];
    if (targets.length === 0) return [];
    const names = neverSyncNames(targets.map((table) => ({ table })));
    const tableMap = kv.get("tables", {});
    for (const fq of targets) delete tableMap[fq];
    kv.set("tables", tableMap);

    const catalog = kv.get("catalog", []);
    for (const node of catalog) {
      if (!Array.isArray(node.children)) continue;
      node.children = node.children.filter((c) => !targets.includes(`${node.name}.${c.name}`));
    }
    kv.set("catalog", catalog);

    const sync = kv.get("sync", {});
    sync.neverSynced = (sync.neverSynced ?? []).filter(
      (e) => !targets.includes(String(e.table ?? "")),
    );
    sync.queue = (sync.queue ?? []).filter(
      (item) => !mentionsAnyTable(String(item.tables ?? ""), names),
    );
    kv.set("sync", sync);
    return targets;
  }

  function namespaceTables(ns) {
    const fqs = new Set();
    for (const fq of Object.keys(kv.get("tables", {}))) {
      if (fq.startsWith(`${ns}.`)) fqs.add(fq);
    }
    for (const node of kv.get("catalog", [])) {
      if (node.name !== ns || !Array.isArray(node.children)) continue;
      for (const child of node.children) {
        if (child.kind === "table") fqs.add(`${ns}.${child.name}`);
      }
    }
    return [...fqs];
  }

  function purgeUser(username) {
    const users = kv.get("users", []);
    const removed = users.filter((u) => u.username === username || u.id === username);
    if (removed.length === 0) return null;
    const ids = new Set(removed.map((u) => u.id));
    kv.set("users", users.filter((u) => !ids.has(u.id)));
    kv.set("sessions", kv.get("sessions", []).filter((s) => !ids.has(s.userId)));
    return removed;
  }

  function purgeTarget(target) {
    const { kind, value } = parsePurgeTarget(target);
    if (!value) return { kind: "unknown", targets: [] };
    if (kind === "user") {
      return { kind, targets: purgeUser(value) ? [value] : [] };
    }
    if (kind === "dataset" || kind === "table") {
      return { kind: "dataset", targets: purgeTables([value]) };
    }
    if (kind) return { kind, targets: [] };
    // Bare target: a username, a fully-qualified dataset, or a namespace.
    if (kv.get("users", []).some((u) => u.username === value || u.id === value)) {
      return { kind: "user", targets: purgeUser(value) ? [value] : [] };
    }
    if (Object.prototype.hasOwnProperty.call(kv.get("tables", {}), value)) {
      return { kind: "dataset", targets: purgeTables([value]) };
    }
    const nsTables = namespaceTables(value);
    if (nsTables.length > 0) return { kind: "namespace", targets: purgeTables(nsTables) };
    return { kind: "unknown", targets: [] };
  }

  function currentSession(req) {
    const sid = parseCookies(req)[COOKIE];
    if (!sid) return null;
    const list = sessions();
    const session = list.find((s) => s.id === sid);
    if (!session) return null;
    if (Date.parse(session.expiresAt) && Date.parse(session.expiresAt) < Date.now()) {
      kv.set("sessions", list.filter((s) => s.id !== sid));
      return null;
    }
    return session;
  }

  function currentUser(req) {
      const session = currentSession(req);
      return session ? findUser(session.userId) : null;
  }

  // Helper: get the current user's session username from cookies
  function currentUserSessionUsername(req) {
    const sid = parseCookies(req)[COOKIE];
    if (!sid) return null;
    const list = sessions();
    const session = list.find((s) => s.id === sid);
    return session ? session.userId : null;
  }

  function createSession(req, user) {
    const list = sessions().map((s) => ({ ...s, current: false }));
    const session = {
      id: `sess-${randomUUID()}`,
      userId: user.id,
      createdAt: nowIso(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      ip: req.socket.remoteAddress ?? "127.0.0.1",
      userAgent: req.headers["user-agent"] ?? "",
      current: true,
    };
    list.push(session);
    kv.set("sessions", list);
    return session;
  }

  const cookieHeader = (sid) => `${COOKIE}=${encodeURIComponent(sid)}; Path=/; HttpOnly; SameSite=Lax`;

  function recordPipelineRun(pipelineId) {
    const pipelines = kv.get("pipelines", []);
    const pipeline = pipelines.find((p) => p.id === pipelineId);
    if (!pipeline) return null;
    const startedAt = nowIso();
    const status = "passed";
    const durationMs = 900;
    const snapshot = (pipeline.lastRun?.snapshot ?? 0) + 1;
    pipeline.lastRun = { status, startedAt, durationMs, snapshot };
    kv.set("pipelines", pipelines);
    const runs = kv.get("runs", []);
    const run = {
      id: `r-${Date.now()}-${runCounter++}`,
      pipeline: pipelineId,
      trigger: "manual",
      startedAt,
      durationMs,
      status,
      snapshot,
    };
    kv.set("runs", [run, ...runs]);
    return { run, pipeline };
  }

  function welcomeSteps() {
    const done = new Set(kv.get("welcomeDone", []));
    return DEFAULT_WELCOME_STEPS.map((s) => ({
      ...s,
      done: s.id === "admin" ? true : done.has(s.id),
    }));
  }

  async function handleApi(req, res, segs) {
    const method = req.method ?? "GET";
    const [resource, ...rest] = segs;

    if (resource === "healthz" && rest.length === 0) {
      if (method !== "GET" && method !== "HEAD") return sendError(res, 405, "Method not allowed");
      return sendJson(res, 200, { ok: true });
    }

    // ---------- auth ----------
    if (resource === "auth") {
      const action = rest[0];
      if (action === "session" && rest.length === 1 && method === "GET") {
        const user = currentUser(req);
        return sendData(res, { session: user ? { user } : null, firstBoot: false });
      }
      if (action === "login" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const username = String(body.username ?? "");
        const password = String(body.password ?? "");
        const authState = kv.get("auth", {});
        const locked = username === "locked" || (authState.lockedUntil ?? 0) > Date.now();
        if (locked) {
          return sendJson(res, 423, clone(fx.auth.loginLockedOut));
        }
        const user = kv.get("users", []).find((u) => u.username === username);
        if (!user || !password) {
          authState.failedAttempts = (authState.failedAttempts ?? 0) + 1;
          if (authState.failedAttempts >= 5) {
            authState.lockedUntil = Date.now() + 15 * 60 * 1000;
            authState.failedAttempts = 0;
          }
          kv.set("auth", authState);
          return sendJson(res, 401, clone(fx.auth.loginFailure));
        }
        authState.failedAttempts = 0;
        authState.lockedUntil = 0;
        kv.set("auth", authState);
        const users = kv.get("users", []);
        const idx = users.findIndex((u) => u.id === user.id);
        if (idx >= 0) {
          users[idx] = { ...users[idx], lastLoginAt: nowIso() };
          kv.set("users", users);
        }
        const session = createSession(req, user);
        return sendData(
          res,
          { ok: true, user, redirect: "/overview" },
          200,
          { "set-cookie": cookieHeader(session.id) },
        );
      }
      if (action === "logout" && rest.length === 1 && method === "POST") {
        const sid = parseCookies(req)[COOKIE];
        if (sid) kv.set("sessions", sessions().filter((s) => s.id !== sid));
        return sendData(res, { ok: true }, 200, {
          "set-cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        });
      }
      if (action === "reset" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const authState = kv.get("auth", {});
        if (authState.resetCodeUsed || body.code !== fx.auth.passwordResetByCode.code) {
          return sendJson(res, 400, clone(fx.auth.passwordResetByCode.failure));
        }
        authState.resetCodeUsed = true;
        kv.set("auth", authState);
        return sendData(res, clone(fx.auth.passwordResetByCode.success));
      }
      if (action === "first-boot" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        if (!body.username || !body.password || body.password !== body.confirm) {
          return sendJson(res, 400, {
            ok: false,
            error: "invalid",
            message: "Passwords do not match.",
          });
        }
        const users = kv.get("users", []);
        let user = users.find((u) => u.username === body.username);
        if (!user) {
          user = {
            id: `u-${randomUUID()}`,
            username: String(body.username),
            displayName: String(body.username),
            role: "admin",
            status: "active",
            createdAt: nowIso(),
            lastLoginAt: nowIso(),
          };
          users.push(user);
          kv.set("users", users);
        }
        const authState = kv.get("auth", {});
        authState.adminCreated = true;
        kv.set("auth", authState);
        const session = createSession(req, user);
        return sendData(
          res,
          { ok: true, user, redirect: "/welcome" },
          200,
          { "set-cookie": cookieHeader(session.id) },
        );
      }
      if (action === "reset-code" && rest.length === 1 && method === "GET") {
        return sendData(res, clone(fx.auth.passwordResetByCode));
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- meta ----------
    if (resource === "meta" && rest.length === 0 && method === "GET") {
      return sendData(res, fx.common.common);
    }
    if (resource === "overview" && rest.length === 0 && method === "GET") {
      const runs = kv.get("runs", []);
      return sendData(res, {
        runs,
        recentRuns: runs.slice(0, 8),
        attention: fx.overview.needsAttention,
        freshness: fx.overview.tableFreshness,
      });
    }
    if (resource === "diagnostics" && rest.length === 0 && method === "GET") {
      return sendData(res, {
        node: fx.common.common.nodeName,
        version: fx.common.common.version,
        generatedAt: nowIso(),
        kernelStatus: fx.common.common.kernelStatus,
        note: "logs and versions only, never table data",
      });
    }

    // ---------- pipelines ----------
    if (resource === "pipelines") {
      if (rest.length === 0 && method === "GET") {
        const list = kv.get("pipelines", []).map((p) => ({
          id: p.id,
          name: p.name,
          path: p.path,
          description: p.description,
          schedule: p.schedule,
          lastRun: p.lastRun,
        }));
        return sendData(res, list);
      }
      if (rest.length === 1 && rest[0] === "ask" && method === "POST") {
        const body = await readBody(req);
        const q = String(body.question ?? "").toLowerCase();
        let answer =
          "I can only answer questions about this pipeline's cells, tests and lineage. Try asking why a table is stale or what a cell does.";
        if (q.includes("stale")) {
          answer =
            "A table is stale when an upstream block commits a new snapshot after the last run. Run the pipeline to refresh it.";
        } else if (q.includes("test") || q.includes("fail")) {
          answer =
            "Tests are @test annotations on SQL blocks. A failing test stops the commit and marks the cell error.";
        } else if (q.includes("lineage") || q.includes("ref(")) {
          answer =
            "Lineage is derived from ref() calls in the cells. Each ref points at a source or an earlier block.";
        } else if (q.includes("snapshot")) {
          answer =
            "Snapshots pin a table version. Pipelines and notebooks can pin snapshot=NN so numbers do not move under you.";
        } else if (q.includes("schedule") || q.includes("cron") || q.includes("02:00")) {
          answer =
            "Schedules are cron expressions. This pipeline runs nightly at 02:00 and on new file drops.";
        }
        return sendData(res, { answer });
      }
      if (rest.length === 1 && method === "GET") {
        const p = kv.get("pipelines", []).find((x) => x.id === rest[0]);
        if (!p) return sendError(res, 404, "Not found");
        return sendData(res, p);
      }
      if (rest.length === 2 && rest[1] === "run" && method === "POST") {
        const result = recordPipelineRun(rest[0]);
        if (!result) return sendError(res, 404, "Not found");
        return sendData(res, {
          ok: true,
          pipeline: result.pipeline.id,
          cells: result.pipeline.cells.length,
          run_id: result.run.id,
        });
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- notebooks ----------
    if (resource === "notebooks") {
      if (rest.length === 0 && method === "GET") {
        const list = kv.get("notebooks", []).map((n) => ({
          id: n.id,
          path: n.path,
          title: n.title,
          language: n.language,
          kernel: n.kernel,
          dirty: n.dirty,
          neverRun: n.neverRun,
          editedAt: n.editedAt,
          cellCount: n.cells.length,
        }));
        return sendData(res, list);
      }
      if (rest.length === 1 && method === "GET") {
        const n = kv.get("notebooks", []).find((x) => x.id === rest[0]);
        if (!n) return sendError(res, 404, "Not found");
        return sendData(res, n);
      }
      if (rest.length === 2 && rest[1] === "run" && method === "POST") {
        const n = kv.get("notebooks", []).find((x) => x.id === rest[0]);
        if (!n) return sendError(res, 404, "Not found");
        const body = await readBody(req);
        return sendData(res, { ok: true, notebook: n.id, cellId: body.cellId ?? null });
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- tables ----------
    if (resource === "tables") {
      if (rest.length === 1 && rest[0] === "catalog" && method === "GET") {
        return sendData(res, kv.get("catalog", []));
      }
      if (rest.length === 0 && method === "GET") {
        const tables = kv.get("tables", {});
        return sendData(
          res,
          Object.values(tables).map((t) => t.fqName),
        );
      }
      if (rest.length === 2 && method === "GET") {
        const fq = `${rest[0]}.${rest[1]}`;
        const table = kv.get("tables", {})[fq];
        if (!table) return sendError(res, 404, "Not found");
        return sendData(res, table);
      }
      if (rest.length === 3 && rest[2] === "export" && method === "POST") {
        const fq = `${rest[0]}.${rest[1]}`;
        if (!kv.get("tables", {})[fq]) return sendError(res, 404, "Not found");
        return sendData(res, { ok: true, destination: "exports/" });
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- sync ----------
    if (resource === "sync") {
      const sync = kv.get("sync", {});
      if (rest.length === 0 && method === "GET") {
        const neverSynced = neverSyncedPolicy();
        const names = neverSyncNames(neverSynced);
        // Never-sync datasets never surface as a pending bundle.
        return sendData(res, {
          ...sync,
          neverSynced,
          queue: (sync.queue ?? []).filter(
            (item) => !mentionsAnyTable(String(item.tables ?? ""), names),
          ),
        });
      }
      if (rest.length === 1 && rest[0] === "retry" && method === "POST") {
        sync.retries = (sync.retries ?? 0) + 1;
        kv.set("sync", sync);
        return sendData(res, { ok: true, status: "No link. Retrying" });
      }
      if (rest.length === 1 && rest[0] === "export-usb" && method === "POST") {
        const names = neverSyncNames(neverSyncedPolicy());
        const queued = sync.queue ?? [];
        const eligible = queued.filter(
          (item) => !mentionsAnyTable(String(item.tables ?? ""), names),
        );
        if (eligible.length !== queued.length) {
          // Never-sync bundles never reach a USB write; drop them from the queue.
          sync.queue = eligible;
          kv.set("sync", sync);
        }
        return sendData(res, { ok: true, written: eligible.length });
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- settings ----------
    if (resource === "settings") {
      const section = rest[0];
      if (section === "modules") {
        if (rest.length === 1 && method === "GET") {
          return sendData(res, kv.get("modules", []));
        }
        if (rest.length === 2 && method === "PATCH") {
          const modules = kv.get("modules", []);
          const mod = modules.find((m) => m.id === rest[1]);
          if (!mod) return sendError(res, 404, "Not found");
          if (mod.alwaysOn) return sendData(res, mod);
          const body = await readBody(req);
          if (typeof body.enabled === "boolean") mod.enabled = body.enabled;
          kv.set("modules", modules);
          return sendData(res, mod);
        }
      }
      if (section === "system" && rest.length === 1 && method === "GET") {
        return sendData(res, fx.settings.system);
      }
      if (section === "backups" && rest.length === 1 && method === "GET") {
        return sendData(res, fx.settings.backups);
      }
      if (section === "api-tokens") {
        if (rest.length === 1 && method === "GET") {
          return sendData(res, kv.get("apiTokens", []));
        }
        if (rest.length === 1 && method === "POST") {
          const body = await readBody(req);
          const token = {
            id: `tok-${Date.now()}`,
            name: body.name ?? "cli · new",
            scopes: body.scopes ?? ["read"],
            createdAt: nowIso(),
            lastUsedAt: null,
            revoked: false,
            secret: `otp_${randomUUID().replace(/-/g, "").slice(0, 8)}…${randomUUID().replace(/-/g, "").slice(0, 4)}`,
          };
          const tokens = kv.get("apiTokens", []);
          kv.set("apiTokens", [token, ...tokens]);
          return sendData(res, token);
        }
        if (rest.length === 2 && rest[1] && rest[1] !== "revoke" && method === "POST") {
          return sendError(res, 404, "Not found");
        }
        if (rest.length === 3 && rest[1] && rest[2] === "revoke" && method === "POST") {
          const tokens = kv.get("apiTokens", []);
          const token = tokens.find((t) => t.id === rest[1]);
          if (!token) return sendError(res, 404, "Not found");
          token.revoked = true;
          kv.set("apiTokens", tokens);
          return sendData(res, token);
        }
      }
      if (section === "error-log" && rest.length === 1 && method === "GET") {
        return sendData(res, kv.get("errorLog", []));
      }
      if (section === "error-log" && rest.length === 2 && rest[1] === "rotate" && method === "POST") {
        const body = await readBody(req);
        const maxEntries = Number(body.maxEntries ?? 100);
        const entries = kv.get("errorLog", []);
        // Keep only the last maxEntries entries
        const capped = entries.slice(-maxEntries);
        kv.set("errorLog", capped);
        return sendData(res, { ok: true, cappedEntries: capped.length, previousCount: entries.length });
      }
      if (section === "error-log" && rest.length === 2 && rest[1] === "export" && method === "GET") {
        const entries = kv.get("errorLog", []);
        return sendData(res, { ok: true, entries });
      }
      if (section === "users") {
        if (rest.length === 1 && method === "GET") {
          return sendData(res, kv.get("users", []));
        }
        if (rest.length === 3 && rest[2] === "add" && method === "POST") {
          const body = await readBody(req);
          const username = String(body.username ?? "");
          const displayName = String(body.displayName ?? username);
          const role = String(body.role ?? "viewer");
          if (!username) {
            return sendError(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const existing = users.find((u) => u.username === username);
          if (existing) {
            return sendError(res, 409, { ok: false, message: "Username already exists." });
          }
          const newUser = {
            id: `u-${randomUUID()}`,
            username,
            displayName,
            role,
            status: "active",
            createdAt: nowIso(),
          };
          users.push(newUser);
          kv.set("users", users);
          return sendData(res, { ok: true, user: newUser });
        }
        if (rest.length === 3 && rest[2] === "disable" && method === "POST") {
          const username = String(rest[1]);
          if (!username) {
            return sendError(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const user = users.find((u) => u.username === username);
          if (!user) {
            return sendError(res, 404, { ok: false, message: "User not found." });
          }
          user.status = "disabled";
          kv.set("users", users);
          // Revoke user's sessions
          const sessions = kv.get("sessions", []);
          kv.set("sessions", sessions.filter((s) => s.userId !== user.id));
          return sendData(res, { ok: true, user });
        }
        if (rest.length === 3 && rest[2] === "reset-code" && method === "POST") {
          const body = await readBody(req);
          const username = String(body.username ?? rest[1]);
          if (!username) {
            return sendError(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const user = users.find((u) => u.username === username);
          if (!user) {
            return sendError(res, 404, { ok: false, message: "User not found." });
          }
          return sendData(res, {
            ok: true,
            code: fx.auth.passwordResetByCode.code,
            message: "Code issued",
          });
        }
      }
      if (section === "password" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const password = String(body.password ?? "");
        const confirm = String(body.confirm ?? "");
        if (password !== confirm) {
          return sendError(res, 400, { ok: false, message: "Passwords do not match." });
        }
        // Hash password using node:crypto (built-in)
        let hash = "";
        try {
          const { createHash } = await import("node:crypto");
          if (password) hash = createHash("sha256").update(password).digest("hex");
        } catch {
          return sendError(res, 500, { ok: false, message: "Hashing unavailable." });
        }
        // Update user's password hash (current session user, or admin fallback for bootstrap flows)
        const users = kv.get("users", []);
        const sessionUserId = currentUserSessionUsername(req);
        const user = users.find((u) => u.username === sessionUserId || u.id === sessionUserId)
          ?? users.find((u) => u.username === "admin");
        if (user && hash) {
          user.passwordHash = hash;
          kv.set("users", users);
        }
        // Revoke all existing sessions (user must re-login after password change)
        kv.set("sessions", []);
        return sendData(res, {
          ok: true,
          message: "Password changed. Your other sessions were signed out.",
        });
      }
      if (section === "display-name" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const displayName = String(body.displayName ?? "");
        if (!displayName) {
          return sendError(res, 400, { ok: false, message: "displayName is required." });
        }
        const users = kv.get("users", []);
        const user = users.find((u) => u.username === currentUserSessionUsername(req) || u.id === currentUserSessionUsername(req));
        if (!user) {
          return sendError(res, 404, { ok: false, message: "User not found." });
        }
        user.displayName = displayName;
        kv.set("users", users);
        return sendData(res, { ok: true, displayName });
      }
      if (section === "delete-data" && rest.length === 1 && method === "DELETE") {
        const body = await readBody(req);
        const target = String(body.target ?? "unknown");
        const purged = purgeTarget(target);
        if (purged.targets.length > 0) {
          const purges = kv.get("purges", []);
          purges.push({ at: nowIso(), target, kind: purged.kind, targets: purged.targets });
          kv.set("purges", purges);
        }
        return sendData(res, { ok: true, deleted: target, purgeLogged: true });
      }
      return sendError(res, 404, "Not found");
    }

    // ---------- welcome ----------
    if (resource === "welcome") {
      if (rest.length === 0 && method === "GET") {
        return sendData(res, { steps: welcomeSteps() });
      }
      if (rest.length === 2 && rest[1] === "done" && method === "POST") {
        const done = new Set(kv.get("welcomeDone", []));
        done.add(rest[0]);
        kv.set("welcomeDone", [...done]);
        return sendData(res, { ok: true });
      }
      return sendError(res, 404, "Not found");
    }

    return sendError(res, 404, "Not found");
  }

  function handleStatic(req, res, pathname) {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") return sendError(res, 405, "Method not allowed");

    const preferConsole =
      pathname.startsWith("/assets/") ||
      pathname === "/mockServiceWorker.js" ||
      isConsoleRoute(pathname);
    const roots = preferConsole ? [consoleDist, siteDist] : [siteDist, consoleDist];
    for (const root of roots) {
      const direct = tryFile(root, pathname);
      if (direct) return serveFile(res, direct, method);
    }

    // SPA fallback for console routes.
    if (isConsoleRoute(pathname)) {
      const index = tryFile(consoleDist, "/index.html");
      if (index) return serveFile(res, index, method);
    }
    // Never SPA-fallback assets: return the site 404 page if present.
    const notFound = tryFile(siteDist, "/404.html");
    if (notFound) return serveFile(res, notFound, method, 404);
    return sendError(res, 404, "Not found");
  }

  const server = createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const rawPath = url.pathname;
      let pathname;
      try {
        pathname = decodeURIComponent(rawPath);
      } catch {
        return sendError(res, 400, "Invalid path encoding");
      }
      if (pathname === "/api" || pathname.startsWith("/api/")) {
        const segs = rawPath
          .split("/")
          .filter(Boolean)
          .map((part) => decodeURIComponent(part));
        if (segs[0] !== "api") return sendError(res, 404, "Not found");
        return await handleApi(req, res, segs.slice(1));
      }
      return handleStatic(req, res, pathname);
    } catch (err) {
      if (err instanceof HttpError) return sendError(res, err.status, err.message);
      console.error("outpost api error:", err);
      return sendError(res, 500, "Internal server error");
    }
  });

  return {
    server,
    kv,
    listen(port = 0, host = "127.0.0.1") {
      return new Promise((resolvePromise, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          const addr = server.address();
          resolvePromise({ host, port: addr.port, url: `http://${host}:${addr.port}` });
        });
      });
    },
    close() {
      return new Promise((resolvePromise) => {
        server.close(() => {
          kv.close();
          resolvePromise();
        });
        server.closeAllConnections?.();
      });
    },
  };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const value = argv[i + 1]?.startsWith("--") || argv[i + 1] === undefined ? "true" : argv[++i];
    args[key] = value;
  }
  return args;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const port = Number(args.port ?? process.env.OUTPOST_PORT ?? 8090);
  const host = args.host ?? process.env.OUTPOST_HOST ?? "127.0.0.1";
  const app = createOutpostServer({
    dbPath: args.db ?? process.env.OUTPOST_DB ?? resolve(__dirname, "../../data/outpost.db"),
    siteDist: args["site-dist"] ?? process.env.OUTPOST_SITE_DIST ?? undefined,
    consoleDist: args["console-dist"] ?? process.env.OUTPOST_CONSOLE_DIST ?? undefined,
  });
  app.listen(port, host).then(({ url }) => {
    console.log(`outpost api listening on ${url}`);
  });
  const shutdown = () => {
    void app.close().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
