/* Probe: T0-AUTH-SESSION
   Claim: Changing a password or disabling a user kills that user's other sessions
   Tier: 0 | Area: auth | applies_if: true */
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
  console.log("=== T0-AUTH-SESSION: Session Revocation ===\n");

  // 1. Create admin and two sessions
  await fetch(`${base}/api/auth/first-boot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123", confirm: "admin123" }),
  });
  const login1 = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  const cookie1 = login1.headers.get("set-cookie")[0].match(/outpost_session=([^;]+)/)?.[1];
  
  const login2 = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  const cookie2 = login2.headers.get("set-cookie")[0].match(/outpost_session=([^;]+)/)?.[1];

  // 2. Change password kills both sessions
  await test("Password change kills other sessions", async () => {
    // The API at /api/settings/password should revoke other sessions
    const res = await fetch(`${base}/api/settings/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        oldPassword: "admin123", 
        newPassword: "newadmin123", 
        confirm: "newadmin123" 
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Password change failed: ${res.status} ${JSON.stringify(data)}`);
    // After password change, old sessions should be invalid
    const check1 = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: "outpost_session=" + cookie1 },
    });
    const check2 = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: "outpost_session=" + cookie2 },
    });
    const d1 = await check1.json();
    const d2 = await check2.json();
    if (d1.data?.session || d2.data?.session) {
      throw new Error(`Sessions not killed after password change: cookie1=${d1.data?.session ? 'active' : 'dead'}, cookie2=${d2.data?.session ? 'active' : 'dead'}`);
    }
  });

  console.log(`\nT0-AUTH-SESSION: ${passed} passed, ${failed} failed out of 1 tests`);
  console.log("========================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });