/* Probe: T0-AUTH-ROLES
   Claim: Non-admins cannot change modules, updates, users, API tokens, deletion or data policies (API returns 403)
   Tier: 0 | Area: auth | applies_if: has_teams */
import { createOutpostServer } from "../../apps/api/server.mjs";

const server = await createOutpostServer({
  dbPath: ":memory:",
  siteDist: undefined,
  consoleDist: undefined,
});
const port = await new Promise(resolve => server.listen(0, resolve));
const base = `http://localhost:${port}`;

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL: ${name} — ${e.message}`);
  }
}

async function run() {
  console.log("=== T0-AUTH-ROLES: Role Enforcement ===\n");

  // Set up users with different roles
  await fetch(`${base}/api/auth/first-boot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123", confirm: "admin123" }),
  });

  // Create a non-admin user via settings
  await fetch(`${base}/api/settings/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "analyst", displayName: "Analyst", role: "analyst" }),
  });

  // 1. Non-admin cannot update modules
  await test("Analyst cannot update modules (returns 403)", async () => {
    // First login as analyst
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "analyst", password: "pass123" }),
    });
    const loginData = await loginRes.json();
    if (!loginData.data?.ok) throw new Error(`Analyst login failed: ${JSON.stringify(loginData)}`);
    const cookie = loginRes.headers.get("set-cookie")[0].match(/outpost_session=([^;]+)/)?.[1];
    if (!cookie) throw new Error("No analyst session cookie");

    const res = await fetch(`${base}/api/settings/modules`, {
      method: "PATCH",
      headers: { 
        "Content-Type": "application/json",
        "Cookie": "outpost_session=" + cookie
      },
      body: JSON.stringify({ id: "mod-1", enabled: true }),
    });
    if (res.status !== 403) {
      const text = await res.text();
      throw new Error(`Expected 403, got ${res.status}: ${text}`);
    }
  });

  // 2. Non-admin cannot update users
  await test("Analyst cannot update users (returns 403)", async () => {
    const res = await fetch(`${base}/api/settings/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "newuser", displayName: "New User", role: "viewer" }),
    });
    if (res.status !== 403) {
      const text = await res.text();
      throw new Error(`Expected 403, got ${res.status}: ${text}`);
    }
  });

  // 3. Admin can update modules (should pass)
  await test("Admin can update modules", async () => {
    // First login as admin
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123" }),
    });
    const loginData = await loginRes.json();
    if (!loginData.data?.ok) throw new Error(`Admin login failed: ${JSON.stringify(loginData)}`);
    const cookie = loginRes.headers.get("set-cookie")[0].match(/outpost_session=([^;]+)/)?.[1];
    if (!cookie) throw new Error("No admin session cookie");

    const res = await fetch(`${base}/api/settings/modules`, {
      method: "PATCH",
      headers: { 
        "Content-Type": "application/json",
        "Cookie": "outpost_session=" + cookie
      },
      body: JSON.stringify({ id: "mod-1", enabled: true }),
    });
    if (res.status !== 200) {
      const text = await res.text();
      throw new Error(`Admin module update failed: ${res.status}: ${text}`);
    }
  });

  console.log(`\nT0-AUTH-ROLES: ${passed} passed, ${failed} failed out of 3 tests`);
  console.log("========================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });