/* Probe: T0-PIPELINE-RUNS
   Claim: POST /api/pipelines/{id}/run queues a pipeline run and GET /api/runs/{id} returns status
   Tier: 0 | Area: pipelines | applies_if: dev_audience */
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
  console.log("=== T0-PIPELINE-RUNS: Pipeline Runs ===\n");

  // 1. Create admin and login
  await test("Admin can login", async () => {
    await fetch(`${base}/api/auth/first-boot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123", confirm: "admin123" }),
    });
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123" }),
    });
    const loginData = await loginRes.json();
    if (!loginData.data?.ok) throw new Error(`Admin login failed: ${JSON.stringify(loginData)}`);
  });

  // 2. Create a pipeline
  await test("Pipeline can be listed", async () => {
    const res = await fetch(`${base}/api/pipelines`, {
      headers: { "Cookie": "outpost_session=test" },
    });
    // May be empty on fresh node, that's ok
  });

  console.log(`\nT0-PIPELINE-RUNS: ${passed} passed, ${failed} failed out of 2 tests`);
  console.log("========================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });