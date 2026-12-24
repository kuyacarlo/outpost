#!/usr/bin/env node
/* Probe: T0-AUTH-RATELIMIT
   Claim: Login and reset endpoints return 429 after N failed attempts.
   Tier: 0 | Area: auth | applies_if: true
   Run: node tests/readiness/auth-ratelimit.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-RATELIMIT";
const { check, finish } = createProbe(ID);

// The node locks an account after 5 failed attempts.
const ATTEMPTS_BEFORE_LIMIT = 5;

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

const badLogin = () =>
  api("/api/auth/login", jsonPost("POST", { username: "probe-nobody", password: "wrong-password" }));
const badReset = () =>
  api(
    "/api/auth/reset",
    jsonPost("POST", {
      username: "probe-nobody",
      code: "000-000",
      newPassword: "ProbePass123!",
      confirm: "ProbePass123!",
    }),
  );

try {
  await check(`the attempt after ${ATTEMPTS_BEFORE_LIMIT} failed logins returns 429`, async () => {
    for (let i = 0; i < ATTEMPTS_BEFORE_LIMIT; i++) {
      const res = await badLogin();
      assert(res.status === 401, `failed login ${i + 1} returned ${res.status}, expected 401: ${res.text}`);
    }
    const limited = await badLogin();
    assert(
      limited.status === 429,
      `expected 429 after ${ATTEMPTS_BEFORE_LIMIT} failed logins, got ${limited.status}: ${limited.text}`,
    );
  });

  await check("the limit keeps blocking further login attempts", async () => {
    const res = await badLogin();
    assert(
      res.status === 429 || res.status === 423,
      `expected a locked/limited response, got ${res.status}: ${res.text}`,
    );
    return `got ${res.status}`;
  });

  await check(`the attempt after ${ATTEMPTS_BEFORE_LIMIT} failed resets returns 429`, async () => {
    const statuses = [];
    for (let i = 0; i < ATTEMPTS_BEFORE_LIMIT; i++) {
      const res = await badReset();
      statuses.push(res.status);
    }
    const limited = await badReset();
    assert(
      limited.status === 429,
      `expected 429 after ${ATTEMPTS_BEFORE_LIMIT} failed resets, got ${limited.status} (earlier attempts: ${statuses.join(", ")}): ${limited.text}`,
    );
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
