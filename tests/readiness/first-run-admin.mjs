/* Probe: T0-AUTH-FIRSTRUN
   Claim: No default credentials; first boot forces creating the admin account
   Tier: 0 | Area: auth | applies_if: self_hosted */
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
  console.log("=== T0-AUTH-FIRSTRUN: First Boot Admin Creation ===\n");

  // When no users exist, first-boot should force admin creation
  await test("First boot creates admin account", async () => {
    // On a fresh node with no users, first-boot should succeed
    const res = await fetch(`${base}/api/auth/first-boot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123", confirm: "admin123" }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`First boot failed: ${res.status} ${JSON.stringify(data)}`);
    if (!data.data?.ok) throw new Error(`First boot not ok: ${JSON.stringify(data)}`);
    // After first boot, user should exist and session should be created
    const sessionRes = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: `outpost_session=${res.headers.get("set-cookie")?.match(/outpost_session=([^;]+)/)?.[1] || ""}` },
    });
    const sessionData = await sessionRes.json();
    if (!sessionData.data?.session) throw new Error("No session after first boot");
  });

  console.log(`\nT0-AUTH-FIRSTRUN: ${passed} passed, ${failed} failed out of 1 tests`);
  console.log("==============================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });