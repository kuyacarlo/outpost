// Readiness probe: Account settings (display name + password change)
import { createOutpostServer } from "../../apps/api/server.mjs";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, tmpdir } from "node:path";

const root = mkdtempSync(join(tmpdir(), "outpost-probe-"));
const dirs = {
  site: join(root, "site"),
  console: join(root, "console"),
};
mkdirSync(dirs.site, { recursive: true });
mkdirSync(dirs.console, { recursive: true });
writeFileSync(join(dirs.site, "index.html"), "<!doctype html><title>Outpost</title></html>");
writeFileSync(join(dirs.site, "404.html"), "<!doctype html><title>Missing</title></html>");
writeFileSync(join(dirs.console, "index.html"), "<!doctype html><title>Outpost</title></html>");

const app = createOutpostServer({
  dbPath: join(root, "outpost.db"),
  siteDist: dirs.site,
  consoleDist: dirs.console,
});

const http = await import("node:http");
const server = await new Promise((resolve) => {
  app.listen(3456, resolve);
});

try {
  // Use test fetch via built-in
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  // Test 1: POST /api/settings/password
  const res1 = await fetch("http://localhost:3456/api/settings/password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "TestPass123!", confirm: "TestPass123!" }),
    signal: controller.signal,
  });
  const data1 = await res1.json();
  if (!res1.ok) throw new Error(`Password change failed: ${JSON.stringify(data1)}`);
  if (!data1.ok) throw new Error("Password change not ok");
  console.log("PASS: POST /api/settings/password ok");

  // Test 2: POST /api/settings/display-name
  const res2 = await fetch("http://localhost:3456/api/settings/display-name", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ displayName: "Test User Updated" }),
    signal: controller.signal,
  });
  const data2 = await res2.json();
  if (!res2.ok) throw new Error(`Display name failed: ${JSON.stringify(data2)}`);
  if (!data2.ok) throw new Error("Display name not ok");
  console.log("PASS: POST /api/settings/display-name ok");

  // Test 3: GET /api/settings/users
  const res3 = await fetch("http://localhost:3456/api/settings/users", { signal: controller.signal });
  const data3 = await res3.json();
  if (!res3.ok) throw new Error(`Users GET failed: ${JSON.stringify(data3)}`);
  console.log("PASS: GET /api/settings/users ok");

  // Test 4: POST /api/settings/users/new/add
  const res4 = await fetch("http://localhost:3456/api/settings/users/new/add", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "probeuser", displayName: "Probe User", role: "member" }),
    signal: controller.signal,
  });
  const data4 = await res4.json();
  if (!res4.ok) throw new Error(`Add user failed: ${JSON.stringify(data4)}`);
  console.log("PASS: POST /api/settings/users/new/add ok");

  // Test 5: POST /api/settings/users/:username/disable
  const res5 = await fetch("http://localhost:3456/api/settings/users/probeuser/disable", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "probeuser" }),
    signal: controller.signal,
  });
  const data5 = await res5.json();
  if (!res5.ok) throw new Error(`Disable user failed: ${JSON.stringify(data5)}`);
  console.log("PASS: POST /api/settings/users/:username/disable ok");

  // Test 6: GET /api/settings/error-log
  const res6 = await fetch("http://localhost:3456/api/settings/error-log", { signal: controller.signal });
  const data6 = await res6.json();
  if (!res6.ok) throw new Error(`Error log GET failed: ${JSON.stringify(data6)}`);
  console.log("PASS: GET /api/settings/error-log ok");

  // Test 7: GET /api/settings/error-log/export
  const res7 = await fetch("http://localhost:3456/api/settings/error-log/export", { signal: controller.signal });
  const data7 = await res7.json();
  if (!res7.ok) throw new Error(`Error log export failed: ${JSON.stringify(data7)}`);
  console.log("PASS: GET /api/settings/error-log/export ok");

  console.log("\nAll account-settings probes PASSED");
} catch (err) {
  console.error("FAIL:", err);
  process.exit(1);
} finally {
  clearTimeout(timeout);
  server.close();
  rmSync(root, { recursive: true, force: true });
}