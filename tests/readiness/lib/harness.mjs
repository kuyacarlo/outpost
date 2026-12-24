// Shared scaffolding for the readiness probes: the runner contract in one place.
//   - prints `ok N - name` / `FAIL N - name: why` lines (the runner excerpts /^(ok|FAIL|RESULT)/)
//   - exit 0 PASS | 1 FAIL | 3 PARTIAL (only where the registry sets partial_ok) | 2 ERROR
//   - boots the API harness in-process on an ephemeral port, in-memory store
// Everything resolves from import.meta.url, so no checkout path is hardcoded.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createOutpostServer } from "../../../apps/api/server.mjs";

export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
export const repoPath = (...parts) => join(REPO_ROOT, ...parts);

export const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

// Source-tree helpers for the probes that audit files rather than HTTP responses.
export function readRepoFile(relPath) {
  const full = repoPath(relPath);
  if (!existsSync(full)) throw new Error(`${relPath} does not exist`);
  return readFileSync(full, "utf8");
}

export function repoFileExists(relPath) {
  return existsSync(repoPath(relPath));
}

export function walkFiles(relDir) {
  const root = repoPath(relDir);
  const out = [];
  if (!existsSync(root)) return out;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(root);
  return out;
}

// The API harness: `listen(port)` resolves { host, port, url }; `close()` returns a Promise.
export function bootApi(options = {}) {
  return createOutpostServer({
    dbPath: ":memory:",
    siteDist: undefined,
    consoleDist: undefined,
    ...options,
  });
}

export function jsonPost(method, payload) {
  return {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  };
}

export function sessionCookieOf(res) {
  return /outpost_session=([^;]+)/.exec(res.setCookie)?.[1] ?? "";
}

export function createProbe(id, { partialOk = false } = {}) {
  let n = 0;
  let passed = 0;
  let failed = 0;

  async function check(name, fn) {
    const index = ++n;
    try {
      const note = await fn();
      passed++;
      console.log(`ok ${index} - ${name}`);
      if (note) console.log(`  ${note}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${index} - ${name}: ${e?.message ?? e}`);
    }
  }

  const stats = () => ({ passed, failed });

  // Exit code follows the runner contract. PARTIAL (3) is only offered where the
  // check registry marks the check partial_ok.
  function finish() {
    console.log(`RESULT ${id}: ${passed} passed, ${failed} failed out of ${passed + failed}`);
    if (failed === 0) return 0;
    if (partialOk && passed > 0) return 3;
    return 1;
  }

  return { check, stats, finish };
}

// Fetch wrapper: never throws on non-2xx; exposes status, parsed body and the session cookie.
export function createClient(getBase) {
  return async function api(path, init = {}) {
    const res = await fetch(`${getBase()}${path}`, init);
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    const setCookie = res.headers.get("set-cookie") ?? "";
    return {
      status: res.status,
      body,
      text,
      setCookie,
      session: /outpost_session=([^;]+)/.exec(setCookie)?.[1] ?? "",
    };
  };
}

// Harness/setup failure: report as ERROR (exit 2), never as a silent pass or a plain FAIL.
export async function failSetup(id, why, ...resources) {
  console.log(`FAIL setup - probe harness could not be prepared: ${why}`);
  console.log(`RESULT ${id}: ERROR`);
  for (const resource of resources) {
    try {
      await resource?.close?.();
    } catch {
      // best effort
    }
  }
  process.exit(2);
}
