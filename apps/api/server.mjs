#!/usr/bin/env node
// Outpost local API + static host. Node built-ins only (node:http, node:sqlite).

import { createServer as createHttpServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { registerHooks } from "node:module";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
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

// Auth policy knobs (owner defaults: lockout after 5 attempts for 15 minutes).
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
// Fixture accounts are sample data. An ephemeral in-memory node (readiness probes, demos)
// gives them this documented demo password; a persistent node ships with no default
// password, so accounts must be provisioned by first-boot or a reset code.
const DEMO_PASSWORD = "probe-pass";

// scrypt password hashing: `$scrypt$n=16384,r=8,p=1$<salt>$<key>`.
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const SCRYPT_KEYLEN = 32;

function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(String(password), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return `$scrypt$n=16384,r=8,p=1$${salt.toString("base64")}$${key.toString("base64")}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== "string" || !stored.startsWith("$scrypt$")) return false;
  const [, , , saltB64, keyB64] = stored.split("$");
  if (!saltB64 || !keyB64) return false;
  try {
    const expected = Buffer.from(keyB64, "base64");
    const actual = scryptSync(String(password), Buffer.from(saltB64, "base64"), expected.length, SCRYPT_PARAMS);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// API token secrets are high-entropy random strings, so a SHA-256 digest is the
// stored verifier (the plaintext secret is shown once and never kept).
const hashTokenSecret = (secret) => createHash("sha256").update(String(secret)).digest("hex");

const randomResetCode = () => {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const pick = () =>
    Array.from(randomBytes(3), (b) => alphabet[b % alphabet.length]).join("");
  return `${pick()}-${pick()}`;
};

const publicUser = (user) => {
  const { passwordHash, ...rest } = user ?? {};
  return rest;
};

const publicToken = (token) => {
  const { secret, secretHash, ...rest } = token ?? {};
  return rest;
};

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

function seedDefaults(kv, demoPassword) {
  // Fixture accounts are sample data; on a demo node they share one hashed demo password.
  const demoHash = demoPassword ? hashPassword(demoPassword) : null;
  const seedUsers = fx.auth.users.map((u) =>
    demoHash ? { ...u, passwordHash: demoHash } : { ...u },
  );
  const seedTokens = fx.settings.apiTokens.map(({ secret, ...rest }) => rest);
  const defaults = {
    users: seedUsers,
    sessions: [],
    auth: {
      failedAttempts: 0,
      lockedUntil: 0,
      lockedUsername: null,
      resetFailures: 0,
      resetLockedUntil: 0,
      adminCreated: false,
    },
    resetCodes: [],
    pipelines: fx.pipelines.pipelines,
    notebooks: fx.notebooks.notebooks,
    tables: fx.tables.tables,
    catalog: fx.tables.catalogTree,
    runs: fx.overview.runTimeline,
    modules: fx.settings.modules,
    apiTokens: seedTokens,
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
  // Ephemeral in-memory nodes are probe/demo nodes and carry the demo password; a
  // persistent node has no default credential unless the caller asks for one.
  const demoPassword =
    options.demoPassword !== undefined
      ? options.demoPassword
      : dbPath === ":memory:"
        ? DEMO_PASSWORD
        : null;
  const kv = openStore(dbPath);
  seedDefaults(kv, demoPassword);
  let runCounter = 0;

  const sessions = () => kv.get("sessions", []);
  const findUser = (id) => kv.get("users", []).find((u) => u.id === id) ?? null;

  // Request principal: a session cookie, an API bearer token, or invalid credentials.
  function bearerToken(req) {
    const raw = req.headers.authorization ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(raw);
    return match ? match[1].trim() : "";
  }

  function authenticate(req) {
    const secret = bearerToken(req);
    if (secret) {
      const digest = hashTokenSecret(secret);
      const token = kv.get("apiTokens", []).find((t) => t.secretHash === digest);
      if (!token || token.revoked) return { kind: "invalid" };
      return { kind: "token", token };
    }
    const user = currentUser(req);
    return user ? { kind: "session", user } : null;
  }

  const isAdmin = (principal) =>
    (principal?.kind === "session" && principal.user?.role === "admin") ||
    (principal?.kind === "token" && (principal.token.scopes ?? []).includes("admin"));

  // Admin-only guard. Sends 401/403 itself and returns true when the request is blocked.
  function guardAdmin(req, res) {
    const principal = authenticate(req);
    if (!principal || principal.kind === "invalid") {
      sendError(res, 401, "Unauthorized");
      return true;
    }
    if (!isAdmin(principal)) {
      sendError(res, 403, "Forbidden");
      return true;
    }
    return false;
  }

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
    const user = session ? findUser(session.userId) : null;
    return user && user.status !== "disabled" ? user : null;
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

    // A presented but unknown/revoked bearer credential is always rejected.
    if (bearerToken(req) && authenticate(req)?.kind === "invalid") {
      return sendError(res, 401, "Unauthorized");
    }

    if (resource === "healthz" && rest.length === 0) {
      if (method !== "GET" && method !== "HEAD") return sendError(res, 405, "Method not allowed");
      return sendJson(res, 200, { ok: true });
    }

    // ---------- auth ----------
    if (resource === "auth") {
      const action = rest[0];
      if (action === "session" && rest.length === 1 && method === "GET") {
        const user = currentUser(req);
        return sendData(res, { session: user ? { user: publicUser(user) } : null, firstBoot: false });
      }
      if (action === "login" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const username = String(body.username ?? "");
        const password = String(body.password ?? "");
        const authState = kv.get("auth", {});
        const now = Date.now();
        if (username === "locked") {
          return sendJson(res, 423, clone(fx.auth.loginLockedOut));
        }
        if ((authState.lockedUntil ?? 0) > now) {
          // A locked-out account gets 429; other accounts see the node-wide 423 lockout.
          if (authState.lockedUsername === username) {
            return sendJson(res, 429, {
              ok: false,
              error: "rate_limited",
              message: "Too many sign-in attempts. Try again later.",
              retryAfterSeconds: Math.ceil(((authState.lockedUntil ?? now) - now) / 1000),
            });
          }
          return sendJson(res, 423, clone(fx.auth.loginLockedOut));
        }
        const users = kv.get("users", []);
        const user = users.find((u) => u.username === username) ?? null;
        if (user && user.status === "disabled") {
          return sendJson(res, 403, {
            ok: false,
            error: "account_disabled",
            message: "This account is disabled. Ask an admin to enable it.",
          });
        }
        const verified =
          Boolean(user) &&
          Boolean(password) &&
          typeof user.passwordHash === "string" &&
          verifyPassword(password, user.passwordHash);
        if (!verified) {
          authState.failedAttempts = (authState.failedAttempts ?? 0) + 1;
          if (authState.failedAttempts >= MAX_FAILED_ATTEMPTS) {
            authState.lockedUntil = now + LOCKOUT_MS;
            authState.lockedUsername = username;
            authState.failedAttempts = 0;
          }
          kv.set("auth", authState);
          return sendJson(res, 401, clone(fx.auth.loginFailure));
        }
        authState.failedAttempts = 0;
        authState.lockedUntil = 0;
        authState.lockedUsername = null;
        kv.set("auth", authState);
        const idx = users.findIndex((u) => u.id === user.id);
        if (idx >= 0) {
          users[idx] = { ...users[idx], lastLoginAt: nowIso() };
          kv.set("users", users);
        }
        const session = createSession(req, user);
        return sendData(
          res,
          { ok: true, user: publicUser(users[idx] ?? user), redirect: "/overview" },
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
        const now = Date.now();
        if ((authState.resetLockedUntil ?? 0) > now || (authState.resetFailures ?? 0) >= MAX_FAILED_ATTEMPTS) {
          authState.resetLockedUntil = now + LOCKOUT_MS;
          kv.set("auth", authState);
          return sendJson(res, 429, {
            ok: false,
            error: "rate_limited",
            message: "Too many reset attempts. Try again later.",
            retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000),
          });
        }
        const rejectCode = () => {
          authState.resetFailures = (authState.resetFailures ?? 0) + 1;
          kv.set("auth", authState);
          return sendJson(res, 400, clone(fx.auth.passwordResetByCode.failure));
        };
        const code = String(body.code ?? "");
        const username = String(body.username ?? "");
        const newPassword = String(body.newPassword ?? body.password ?? "");
        const confirm = body.confirm === undefined ? newPassword : String(body.confirm);
        const codes = kv.get("resetCodes", []);
        const entry = codes.find(
          (c) => c.code === code && !c.used && (!username || c.username === username),
        );
        if (!code || !entry || Date.parse(entry.expiresAt) < now) return rejectCode();
        if (!newPassword || newPassword !== confirm) {
          return sendJson(res, 400, { ok: false, error: "invalid", message: "Passwords do not match." });
        }
        const users = kv.get("users", []);
        const user = users.find((u) => u.username === entry.username);
        if (!user) return rejectCode();
        entry.used = true;
        entry.usedAt = nowIso();
        kv.set("resetCodes", codes);
        user.passwordHash = hashPassword(newPassword);
        kv.set("users", users);
        // A reset signs the account out everywhere.
        kv.set("sessions", sessions().filter((s) => s.userId !== user.id));
        authState.resetFailures = 0;
        authState.resetLockedUntil = 0;
        kv.set("auth", authState);
        return sendData(res, clone(fx.auth.passwordResetByCode.success));
      }
      if (action === "first-boot" && rest.length === 1 && method === "POST") {
        const body = await readBody(req);
        const authState = kv.get("auth", {});
        if (authState.adminCreated) {
          return sendJson(res, 409, {
            ok: false,
            error: "already_provisioned",
            message: "This node already has an admin account. Sign in instead.",
          });
        }
        const username = String(body.username ?? "");
        const password = String(body.password ?? "");
        const confirm = String(body.confirm ?? "");
        if (!username || !password || password !== confirm) {
          return sendJson(res, 400, {
            ok: false,
            error: "invalid",
            message: "Passwords do not match.",
          });
        }
        const users = kv.get("users", []);
        let user = users.find((u) => u.username === username);
        if (!user) {
          user = {
            id: `u-${randomUUID()}`,
            username,
            displayName: username,
            role: "admin",
            status: "active",
            createdAt: nowIso(),
            lastLoginAt: nowIso(),
          };
          users.push(user);
        }
        user.role = "admin";
        user.status = "active";
        user.passwordHash = hashPassword(password);
        user.lastLoginAt = nowIso();
        kv.set("users", users);
        authState.adminCreated = true;
        kv.set("auth", authState);
        const session = createSession(req, user);
        return sendData(
          res,
          { ok: true, user: publicUser(user), redirect: "/welcome" },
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

    // ---------- runs ----------
    if (resource === "runs" && rest.length === 1 && method === "GET") {
      const run = kv.get("runs", []).find((r) => r.id === rest[0]);
      if (!run) return sendError(res, 404, "Not found");
      return sendData(res, run);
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
          if (guardAdmin(req, res)) return;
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
          if (guardAdmin(req, res)) return;
          return sendData(res, kv.get("apiTokens", []).map(publicToken));
        }
        if (rest.length === 1 && method === "POST") {
          if (guardAdmin(req, res)) return;
          const body = await readBody(req);
          const secret = `otp_${randomBytes(18).toString("base64url")}`;
          const token = {
            id: `tok-${Date.now()}`,
            name: body.name ?? "cli · new",
            scopes: body.scopes ?? ["read"],
            createdAt: nowIso(),
            lastUsedAt: null,
            revoked: false,
            secretHash: hashTokenSecret(secret),
          };
          const tokens = kv.get("apiTokens", []);
          kv.set("apiTokens", [token, ...tokens]);
          // The plaintext secret is shown once, on creation only.
          return sendData(res, { ...publicToken(token), secret });
        }
        if (rest.length === 2 && rest[1] && rest[1] !== "revoke" && method === "POST") {
          return sendError(res, 404, "Not found");
        }
        if (rest.length === 3 && rest[1] && rest[2] === "revoke" && method === "POST") {
          if (guardAdmin(req, res)) return;
          const tokens = kv.get("apiTokens", []);
          const token = tokens.find((t) => t.id === rest[1]);
          if (!token) return sendError(res, 404, "Not found");
          token.revoked = true;
          kv.set("apiTokens", tokens);
          return sendData(res, publicToken(token));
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
          return sendData(res, kv.get("users", []).map(publicUser));
        }
        if (rest.length === 3 && rest[2] === "add" && method === "POST") {
          if (guardAdmin(req, res)) return;
          const body = await readBody(req);
          const username = String(body.username ?? "");
          const displayName = String(body.displayName ?? username);
          const role = String(body.role ?? "viewer");
          if (!username) {
            return sendJson(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const existing = users.find((u) => u.username === username);
          if (existing) {
            return sendJson(res, 409, { ok: false, message: "Username already exists." });
          }
          const newUser = {
            id: `u-${randomUUID()}`,
            username,
            displayName,
            role,
            status: "active",
            createdAt: nowIso(),
          };
          // On a demo node added accounts get the demo password; on a persistent node
          // the account has no password until the owner redeems an admin reset code.
          if (demoPassword) newUser.passwordHash = hashPassword(demoPassword);
          users.push(newUser);
          kv.set("users", users);
          return sendData(res, { ok: true, user: publicUser(newUser) });
        }
        if (rest.length === 3 && rest[2] === "disable" && method === "POST") {
          if (guardAdmin(req, res)) return;
          const username = String(rest[1]);
          if (!username) {
            return sendJson(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const user = users.find((u) => u.username === username);
          if (!user) {
            return sendJson(res, 404, { ok: false, message: "User not found." });
          }
          user.status = "disabled";
          kv.set("users", users);
          // Revoke user's sessions
          const sessions = kv.get("sessions", []);
          kv.set("sessions", sessions.filter((s) => s.userId !== user.id));
          return sendData(res, { ok: true, user: publicUser(user) });
        }
        if (rest.length === 3 && rest[2] === "reset-code" && method === "POST") {
          const body = await readBody(req);
          const username = String(body.username ?? rest[1]);
          if (!username) {
            return sendJson(res, 400, { ok: false, message: "username is required." });
          }
          const users = kv.get("users", []);
          const user = users.find((u) => u.username === username);
          if (!user) {
            return sendJson(res, 404, { ok: false, message: "User not found." });
          }
          const entry = {
            code: randomResetCode(),
            username: user.username,
            issuedBy: authenticate(req)?.user?.id ?? "u-admin",
            issuedAt: nowIso(),
            expiresAt: new Date(Date.now() + RESET_CODE_TTL_MS).toISOString(),
            singleUse: true,
            used: false,
          };
          // Issuing a new code invalidates the user's older unused codes.
          const codes = kv
            .get("resetCodes", [])
            .filter((c) => c.username !== user.username || c.used);
          kv.set("resetCodes", [...codes, entry]);
          return sendData(res, {
            ok: true,
            code: entry.code,
            expiresAt: entry.expiresAt,
            message: "Code issued",
          });
        }
      }
      if (section === "password" && rest.length === 1 && method === "POST") {
        const principal = authenticate(req);
        if (!principal || principal.kind !== "session") {
          return sendError(res, 401, "Unauthorized");
        }
        const body = await readBody(req);
        const password = String(body.password ?? "");
        const confirm = String(body.confirm ?? "");
        if (!password || password !== confirm) {
          return sendJson(res, 400, { ok: false, message: "Passwords do not match." });
        }
        const users = kv.get("users", []);
        const user = users.find((u) => u.id === principal.user.id);
        if (!user) return sendJson(res, 404, { ok: false, message: "User not found." });
        user.passwordHash = hashPassword(password);
        kv.set("users", users);
        // A password change signs that account out everywhere (must sign in again).
        kv.set("sessions", kv.get("sessions", []).filter((s) => s.userId !== user.id));
        return sendData(res, {
          ok: true,
          message: "Password changed. Your other sessions were signed out.",
        });
      }
      if (section === "display-name" && rest.length === 1 && method === "POST") {
        const principal = authenticate(req);
        if (!principal || principal.kind !== "session") {
          return sendError(res, 401, "Unauthorized");
        }
        const body = await readBody(req);
        const displayName = String(body.displayName ?? "");
        if (!displayName) {
          return sendJson(res, 400, { ok: false, message: "displayName is required." });
        }
        const users = kv.get("users", []);
        const user = users.find((u) => u.id === principal.user.id);
        if (!user) {
          return sendJson(res, 404, { ok: false, message: "User not found." });
        }
        user.displayName = displayName;
        kv.set("users", users);
        return sendData(res, { ok: true, displayName });
      }
      if (section === "delete-data" && rest.length === 1 && method === "DELETE") {
        if (guardAdmin(req, res)) return;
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
