#!/usr/bin/env node
/* Probe: T0-AUTH-RESET
   Claim: Password reset works offline (admin-issued code) and codes expire and are single-use.
   Tier: 0 | Area: auth | applies_if: true
   Run: node tests/readiness/auth-reset.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-RESET";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

const NEW_PASSWORD = "ProbePass123!";
let issuedCode = "";

try {
  // Expiry is checked on a throwaway node: a reset attempt there must not consume the
  // single-use code that the rest of this probe exercises.
  await check("a reset code past its expiry is rejected", async () => {
    const node = bootApi();
    try {
      const nodeBase = (await node.listen(0)).url;
      const published = await fetch(`${nodeBase}/api/auth/reset-code`).then((r) => r.json());
      const { code, expiresAt } = published?.data ?? {};
      assert(code, `GET /api/auth/reset-code published no code: ${JSON.stringify(published)}`);
      assert(
        Date.parse(expiresAt) < Date.now(),
        `fixture code is not past its expiry (${expiresAt}), cannot exercise expiry`,
      );
      const res = await fetch(
        `${nodeBase}/api/auth/reset`,
        jsonPost("POST", {
          username: "research.assistant",
          code,
          newPassword: NEW_PASSWORD,
          confirm: NEW_PASSWORD,
        }),
      );
      const body = await res.text();
      assert(res.status >= 400, `expired code (expired ${expiresAt}) was accepted: HTTP ${res.status} ${body}`);
    } finally {
      await node.close();
    }
  });

  await check("an admin can issue a reset code for a user", async () => {
    const res = await api(
      "/api/settings/users/ana/reset-code",
      jsonPost("POST", { username: "ana" }),
    );
    assert(res.status === 200, `POST /api/settings/users/ana/reset-code returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    issuedCode = res.body?.data?.code ?? "";
    assert(issuedCode !== "", `no code in response: ${res.text}`);
  });

  await check("the issued code resets the password", async () => {
    assert(issuedCode !== "", "no admin-issued code to reset with");
    const res = await api(
      "/api/auth/reset",
      jsonPost("POST", {
        username: "ana",
        code: issuedCode,
        newPassword: NEW_PASSWORD,
        confirm: NEW_PASSWORD,
      }),
    );
    assert(res.status === 200, `POST /api/auth/reset returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
  });

  await check("the reset code is single-use", async () => {
    assert(issuedCode !== "", "no admin-issued code to reuse");
    const res = await api(
      "/api/auth/reset",
      jsonPost("POST", {
        username: "ana",
        code: issuedCode,
        newPassword: "AnotherPass123!",
        confirm: "AnotherPass123!",
      }),
    );
    assert(res.status >= 400, `a used code was accepted again: HTTP ${res.status} ${res.text}`);
    assert(res.body?.data?.ok !== true, `body: ${res.text}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
