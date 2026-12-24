#!/usr/bin/env node
/* Probe: T0-HEALTH-BACKEND
   Claim: The node backend answers /api/healthz at boot and stays responsive.
   Tier: 0 | Area: health | applies_if: production
   Run: node tests/readiness/health-backend.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
} from "./lib/harness.mjs";

const ID = "T0-HEALTH-BACKEND";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

try {
  await check("GET /api/healthz answers 200 ok at boot", async () => {
    const res = await api("/api/healthz", { headers: { accept: "application/json" } });
    assert(res.status === 200, `GET /api/healthz returned ${res.status}: ${res.text}`);
    assert(res.body?.ok === true, `healthz body: ${res.text}`);
  });

  await check("GET /api/meta returns the node identity", async () => {
    const res = await api("/api/meta", { headers: { accept: "application/json" } });
    assert(res.status === 200, `GET /api/meta returned ${res.status}: ${res.text}`);
    const meta = res.body?.data ?? {};
    assert(typeof meta.nodeName === "string" && meta.nodeName !== "", `missing nodeName: ${res.text}`);
    assert(typeof meta.version === "string" && meta.version !== "", `missing version: ${res.text}`);
  });

  await check("the backend stays responsive after the health check", async () => {
    const res = await api("/api/overview", { headers: { accept: "application/json" } });
    assert(res.status === 200, `GET /api/overview returned ${res.status}: ${res.text}`);
    assert(Array.isArray(res.body?.data?.runs), `overview has no run timeline: ${res.text}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
