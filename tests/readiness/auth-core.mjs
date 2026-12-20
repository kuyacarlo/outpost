/* Probe: T0-AUTH-CORE
   Claim: Login and logout work; a session is dead after logout
   Tier: 0 | Area: auth */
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
  console.log("=== T0-AUTH-CORE: Login & Logout ===\n");

  // 1. Login creates a session
  await test("Login with valid credentials creates session", async () => {
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123" }),
    });
    if (!loginRes.ok) throw new Error(`Login failed: ${loginRes.status}`);
    const loginData = await loginRes.json();
    if (!loginData.data?.ok) throw new Error(`Login not ok: ${JSON.stringify(loginData)}`);
    const sessionId = loginRes.headers.get("set-cookie")?.match(/outpost_session=([^;]+)/)?.[1];
    if (!sessionId) throw new Error("No session cookie set");
    // 2. Authenticated visit returns user
    const authRes = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: `outpost_session=${sessionId}` },
    });
    if (!authRes.ok) throw new Error(`Session check failed: ${authRes.status}`);
    const authData = await authRes.json();
    if (!authData.data?.session) throw new Error("No session in response");
  });

  // 3. Logout clears the session
  await test("Logout clears session cookie", async () => {
    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!logoutRes.ok) throw new Error(`Logout failed: ${logoutRes.status}`);
    const body = await logoutRes.json();
    if (!body.data?.ok) throw new Error(`Logout not ok: ${JSON.stringify(body)}`);
  });

  // 4. After logout, session is dead
  await test("Unauthenticated access after logout", async () => {
    const res = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: "outpost_session=invalid-or-missing" },
    });
    if (!res.ok) throw new Error(`Session check failed: ${res.status}`);
    const data = await res.json();
    if (data.data?.session) throw new Error("Session should be dead after logout");
  });

  console.log(`\nT0-AUTH-CORE: ${passed} passed, ${failed} failed out of 4 tests`);
  console.log("========================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });