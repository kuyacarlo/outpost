// MSW handlers returning @outpost/fixtures with simulated latency.
// Response shape: { data: ... } for lists, plain objects for single resources.

import { http, HttpResponse } from "msw";
import {
  auth,
  overview,
  pipelines,
  notebooks,
  tables,
  sync,
  settings,
  common,
} from "@outpost/fixtures";
import type { User } from "@outpost/fixtures";

const json = (data: unknown, status = 200) =>
  HttpResponse.json({ data }, { status });

const SESSION_KEY = "outpost-demo-session";
type MockSession = { user: User } | null;
const publicDemo = import.meta.env.VITE_PUBLIC_DEMO === "true";
const demoSession: MockSession = { user: auth.users[0] };

function readSession(): MockSession {
  if (publicDemo) return demoSession;
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? "null") as MockSession;
    return value?.user?.username ? value : null;
  } catch {
    return null;
  }
}

function writeSession(session: MockSession) {
  if (typeof window === "undefined") return;
  if (session) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else window.sessionStorage.removeItem(SESSION_KEY);
}

// Mutable mock state (module-level; MSW runs in the page).
const state = {
  session: readSession(),
  firstBoot: false,
  failedAttempts: 0,
  lockedUntil: 0,
  modules: settings.modules.map((m) => ({ ...m })),
  apiTokens: settings.apiTokens.map((t) => ({ ...t })),
  resetCodeUsed: false,
  adminCreated: false,
  welcomeDone: new Set<string>(),
  syncRetries: 0,
};

export function resetMockState() {
  state.session = null;
  writeSession(null);
  state.firstBoot = false;
  state.failedAttempts = 0;
  state.lockedUntil = 0;
  state.modules = settings.modules.map((m) => ({ ...m }));
  state.apiTokens = settings.apiTokens.map((t) => ({ ...t }));
  state.resetCodeUsed = false;
  state.adminCreated = false;
  state.welcomeDone.clear();
  state.syncRetries = 0;
}

export function mockState() {
  return state;
}

const delay = () => new Promise((r) => setTimeout(r, 150 + Math.random() * 250));

const LOCKED_USERNAME = "locked";
const MAX_ATTEMPTS = 5;

export const handlers = [
  // ---------- auth ----------
  http.get("/api/auth/session", async () => {
    await delay();
    return json({ session: state.session, firstBoot: state.firstBoot });
  }),

  http.post("/api/auth/login", async ({ request }) => {
    await delay();
    const body = (await request.json()) as { username?: string; password?: string };
    const username = body.username ?? "";
    if (username === LOCKED_USERNAME || state.failedAttempts >= MAX_ATTEMPTS) {
      state.lockedUntil = Date.now() + 15 * 60 * 1000;
      state.failedAttempts = 0;
      return HttpResponse.json({ ...auth.loginLockedOut }, { status: 423 });
    }
    if (Date.now() < state.lockedUntil) {
      return HttpResponse.json({ ...auth.loginLockedOut }, { status: 423 });
    }
    // Any credentials work for fixture users; unknown users count as failures.
    const user = auth.users.find((u) => u.username === username);
    if (!user) {
      state.failedAttempts += 1;
      if (state.failedAttempts >= MAX_ATTEMPTS) {
        state.lockedUntil = Date.now() + 15 * 60 * 1000;
        return HttpResponse.json({ ...auth.loginLockedOut }, { status: 423 });
      }
      return HttpResponse.json({ ...auth.loginFailure }, { status: 401 });
    }
    state.failedAttempts = 0;
    state.session = { user };
    writeSession(state.session);
    return json({ ok: true, user, redirect: "/overview" });
  }),

  http.post("/api/auth/logout", async () => {
    await delay();
    state.session = publicDemo ? demoSession : null;
    writeSession(state.session);
    return json({ ok: true });
  }),

  http.post("/api/auth/reset", async ({ request }) => {
    await delay();
    const body = (await request.json()) as { code?: string; password?: string };
    if (state.resetCodeUsed || body.code !== auth.passwordResetByCode.code) {
      return HttpResponse.json({ ...auth.passwordResetByCode.failure }, { status: 400 });
    }
    state.resetCodeUsed = true;
    return json(auth.passwordResetByCode.success);
  }),

  http.post("/api/auth/first-boot", async ({ request }) => {
    await delay();
    const body = (await request.json()) as {
      username?: string;
      password?: string;
      confirm?: string;
    };
    if (!body.username || !body.password || body.password !== body.confirm) {
      return HttpResponse.json(
        { ok: false, error: "invalid", message: "Passwords do not match." },
        { status: 400 },
      );
    }
    state.adminCreated = true;
    state.firstBoot = false;
    state.session = {
      user: {
        ...auth.users[0],
        username: body.username,
        displayName: body.username,
      },
    };
    writeSession(state.session);
    return json({ ok: true, redirect: "/welcome" });
  }),

  http.get("/api/auth/reset-code", async () => {
    await delay();
    return json(auth.passwordResetByCode);
  }),

  // ---------- meta ----------
  http.get("/api/meta", async () => {
    await delay();
    return json(common.common);
  }),

  http.get("/api/overview", async () => {
    await delay();
    return json({
      runs: overview.runTimeline,
      recentRuns: overview.recentRuns,
      attention: overview.needsAttention,
      freshness: overview.tableFreshness,
    });
  }),

  // ---------- pipelines ----------
  http.get("/api/pipelines", async () => {
    await delay();
    return json(pipelines.pipelines.map((p) => ({
        id: p.id,
        name: p.name,
        path: p.path,
        description: p.description,
        schedule: p.schedule,
        lastRun: p.lastRun,
      })));
  }),

  http.get("/api/pipelines/:id", async ({ params }) => {
    await delay();
    const p = pipelines.pipelines.find((x) => x.id === params.id);
    if (!p) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return json(p);
  }),

  http.post("/api/pipelines/:id/run", async ({ params }) => {
    await delay();
    const p = pipelines.pipelines.find((x) => x.id === params.id);
    if (!p) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return json({ ok: true, pipeline: p.id, cells: p.cells.length });
  }),

  http.post("/api/pipelines/ask", async ({ request }) => {
    await delay();
    const body = (await request.json()) as { question?: string; pipelineId?: string };
    const q = (body.question ?? "").toLowerCase();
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
    return json({ answer });
  }),

  // ---------- notebooks ----------
  http.get("/api/notebooks", async () => {
    await delay();
    return json(notebooks.notebooks.map((n) => ({
        id: n.id,
        path: n.path,
        title: n.title,
        language: n.language,
        kernel: n.kernel,
        dirty: n.dirty,
        neverRun: n.neverRun,
        editedAt: n.editedAt,
        cellCount: n.cells.length,
      })));
  }),

  http.get("/api/notebooks/:id", async ({ params }) => {
    await delay();
    const n = notebooks.notebooks.find((x) => x.id === params.id);
    if (!n) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return json(n);
  }),

  http.post("/api/notebooks/:id/run", async ({ params, request }) => {
    await delay();
    const n = notebooks.notebooks.find((x) => x.id === params.id);
    if (!n) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as { cellId?: string };
    return json({ ok: true, notebook: n.id, cellId: body.cellId ?? null });
  }),

  // ---------- tables ----------
  http.get("/api/tables/catalog", async () => {
    await delay();
    return json(tables.catalogTree);
  }),

  http.get("/api/tables/:ns/:name", async ({ params }) => {
    await delay();
    const fq = `${params.ns}.${params.name}`;
    const t = tables.tables[fq];
    if (!t) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return json(t);
  }),

  http.get("/api/tables", async () => {
    await delay();
    return json(Object.values(tables.tables).map((t) => t.fqName));
  }),

  http.post("/api/tables/:ns/:name/export", async () => {
    await delay();
    return json({ ok: true, destination: "exports/" });
  }),

  // ---------- sync ----------
  http.get("/api/sync", async () => {
    await delay();
    return json({
      targets: sync.syncTargets,
      queue: sync.syncQueue,
      history: sync.syncHistory,
      neverSynced: sync.neverSynced,
      retries: state.syncRetries,
    });
  }),

  http.post("/api/sync/retry", async () => {
    await delay();
    state.syncRetries += 1;
    return json({ ok: true, status: "No link. Retrying" });
  }),

  http.post("/api/sync/export-usb", async () => {
    await delay();
    return json({ ok: true, written: sync.syncQueue.length });
  }),

  // ---------- settings ----------
  http.get("/api/settings/modules", async () => {
    await delay();
    return json(state.modules);
  }),

  http.patch("/api/settings/modules/:id", async ({ params, request }) => {
    await delay();
    const body = (await request.json()) as { enabled?: boolean };
    const m = state.modules.find((x) => x.id === params.id);
    if (!m) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    if (m.alwaysOn) return json(m);
    if (typeof body.enabled === "boolean") m.enabled = body.enabled;
    return json(m);
  }),

  http.get("/api/settings/system", async () => {
    await delay();
    return json(settings.system);
  }),

  http.get("/api/settings/backups", async () => {
    await delay();
    return json(settings.backups);
  }),

  http.get("/api/settings/api-tokens", async () => {
    await delay();
    return json(state.apiTokens);
  }),

  http.post("/api/settings/api-tokens", async ({ request }) => {
    await delay();
    const body = (await request.json()) as { name?: string; scopes?: string[] };
    const token = {
      id: `tok-${Date.now()}`,
      name: body.name ?? "cli · new",
      scopes: body.scopes ?? ["read"],
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revoked: false,
      secret: `otp_${Math.random().toString(16).slice(2, 10)}…${Math.random().toString(16).slice(2, 6)}`,
    };
    state.apiTokens = [token, ...state.apiTokens];
    return json(token);
  }),

  http.post("/api/settings/api-tokens/:id/revoke", async ({ params }) => {
    await delay();
    const t = state.apiTokens.find((x) => x.id === params.id);
    if (t) t.revoked = true;
    return json(t);
  }),

  http.get("/api/settings/error-log", async () => {
    await delay();
    return json(settings.errorLog);
  }),

  http.get("/api/settings/users", async () => {
    await delay();
    return json(auth.users);
  }),

  http.post("/api/settings/users/:id/reset-code", async () => {
    await delay();
    return json({
      ok: true,
      code: auth.passwordResetByCode.code,
      message: "Code issued",
    });
  }),

  http.delete("/api/settings/delete-data", async ({ request }) => {
    await delay();
    const body = (await request.json()) as { target?: string };
    return json({ ok: true, deleted: body.target ?? "unknown", purgeLogged: true });
  }),

  http.post("/api/settings/password", async () => {
    await delay();
    return json({ ok: true, message: settings.account.passwordChange.doneMessage });
  }),

  // ---------- welcome ----------
  http.get("/api/welcome", async () => {
    await delay();
    return json({
      steps: [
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
          done: state.welcomeDone.has("source"),
          href: "/pipelines",
          linkLabel: "Open pipelines",
        },
        {
          id: "block",
          title: "Write your first block",
          detail: "A SQL or Python file that cleans one table.",
          done: state.welcomeDone.has("block"),
          href: "/pipelines",
          linkLabel: "Open pipelines",
        },
        {
          id: "sync-target",
          title: "Add a hub or a USB drive",
          detail: "Where snapshots go when a link appears.",
          done: state.welcomeDone.has("sync-target"),
          href: "/sync",
          linkLabel: "Open sync",
        },
        {
          id: "backups",
          title: "Set up backups",
          detail: "Pick a drive and run a restore test.",
          done: state.welcomeDone.has("backups"),
          href: "/settings/backups",
          linkLabel: "Open backups",
        },
      ],
    });
  }),

  http.post("/api/welcome/:step/done", async ({ params }) => {
    await delay();
    state.welcomeDone.add(String(params.step));
    return json({ ok: true });
  }),

  // ---------- diagnostics ----------
  http.get("/api/diagnostics", async () => {
    await delay();
    return json({
      node: common.common.nodeName,
      version: common.common.version,
      generatedAt: new Date().toISOString(),
      kernelStatus: common.common.kernelStatus,
      note: "logs and versions only, never table data",
    });
  }),
];
