#!/usr/bin/env node
/* Probe: T0-AUTH-FIRSTRUN
   Claim: No default credentials; first boot forces creating the admin account.
   Tier: 0 | Area: auth | applies_if: self_hosted
   Run: node tests/readiness/first-run-admin.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-FIRSTRUN";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

const ADMIN_PASSWORD = "ProbePass123!";

try {
  await check("a fresh node rejects default credentials", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: "admin" }));
    assert(
      res.status >= 400,
      `default credentials admin/admin were accepted on a fresh node: HTTP ${res.status}${res.session ? " with a session cookie" : ""}`,
    );
    assert(res.session === "", "a session cookie was issued for default credentials");
  });

  await check("first boot refuses a mismatched password confirmation", async () => {
    const res = await api(
      "/api/auth/first-boot",
      jsonPost("POST", { username: "admin", password: "OnePass123!", confirm: "OtherPass123!" }),
    );
    assert(res.status === 400, `expected 400, got ${res.status}: ${res.text}`);
    assert(res.session === "", "a session was started from a mismatched confirmation");
  });

  await check("first boot creates the admin account and signs it in", async () => {
    const res = await api(
      "/api/auth/first-boot",
      jsonPost("POST", { username: "admin", password: ADMIN_PASSWORD, confirm: ADMIN_PASSWORD }),
    );
    assert(res.status === 200, `POST /api/auth/first-boot returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    assert(res.session !== "", "first boot did not start a session");
    const session = await api("/api/auth/session", { headers: { cookie: `outpost_session=${res.session}` } });
    const user = session.body?.data?.session?.user;
    assert(user?.username === "admin", `first-boot session does not resolve to admin: ${session.text}`);
    assert(user?.role === "admin", `first-boot account has role ${user?.role}, expected admin`);
  });

  await check("first boot is closed once the admin account exists", async () => {
    const res = await api(
      "/api/auth/first-boot",
      jsonPost("POST", { username: "probe.second", password: ADMIN_PASSWORD, confirm: ADMIN_PASSWORD }),
    );
    assert(
      res.status >= 400,
      `first-boot ran again after the admin account existed and created probe.second: HTTP ${res.status}`,
    );
    const users = app.kv.get("users", []).map((u) => u.username);
    assert(!users.includes("probe.second"), `second first-boot added a user: ${users.join(", ")}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
