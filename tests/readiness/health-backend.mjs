/* Probe: T0-HEALTH-BACKEND
   Claim: Go backend answers /api/healthz at boot and is responsive
   Tier: 0 | Area: health | applies_if: production */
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
  console.log("=== T0-HEALTH-BACKEND: Backend Health ===\n");

  // 1. Health check endpoint is reachable and returns ok
  await test("Health endpoint responds 200", async () => {
    const res = await fetch(`${base}/api/healthz`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Healthz returned ${res.status}`);
    const data = await res.json();
    if (data.ok !== true) throw new Error(`Healthz body: ${JSON.stringify(data)}`);
  });

  // 2. Meta endpoint returns structured data
  await test("Meta endpoint returns data", async () => {
    const res = await fetch(`${base}/api/meta`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Meta returned ${res.status}`);
    const data = await res.json();
    if (!data.node) throw new Error(`Missing node in meta response`);
  });

  console.log(`\nT0-HEALTH-BACKEND: ${passed} passed, ${failed} failed out of 2 tests`);
  console.log("========================================\n");
  server.close();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });