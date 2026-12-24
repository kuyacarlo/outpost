#!/usr/bin/env node
/* Probe: T0-AUTH-CORE
   Claim: Login and logout work; a session is dead after logout.
   Tier: 0 | Area: auth | applies_if: true
   Run: node tests/readiness/auth-core.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-CORE";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let session = "";

try {
  await check("login with valid credentials issues a session cookie", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: "probe-pass" }));
    assert(res.status === 200, `POST /api/auth/login returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `login body: ${res.text}`);
    assert(res.session !== "", "login did not set an outpost_session cookie");
    session = res.session;
  });

  await check("login with a wrong password is rejected", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: "wrong-password" }));
    assert(res.status === 401, `expected 401 for a wrong password, got ${res.status}: ${res.text}`);
    assert(res.session === "", "a session cookie was issued for a wrong password");
  });

  await check("the session cookie resolves to the signed-in user", async () => {
    const res = await api("/api/auth/session", { headers: { cookie: `outpost_session=${session}` } });
    assert(res.status === 200, `GET /api/auth/session returned ${res.status}`);
    assert(
      res.body?.data?.session?.user?.username === "admin",
      `session does not resolve to admin: ${res.text}`,
    );
  });

  await check("logout ends the session", async () => {
    const out = await api("/api/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `outpost_session=${session}` },
      body: JSON.stringify({}),
    });
    assert(out.status === 200, `POST /api/auth/logout returned ${out.status}: ${out.text}`);
    assert(out.body?.data?.ok === true, `logout body: ${out.text}`);
    const after = await api("/api/auth/session", { headers: { cookie: `outpost_session=${session}` } });
    assert(after.status === 200, `GET /api/auth/session returned ${after.status}`);
    assert(after.body?.data?.session == null, `session still resolves after logout: ${after.text}`);
  });

  await check("an unknown session cookie resolves to no user", async () => {
    const res = await api("/api/auth/session", { headers: { cookie: "outpost_session=not-a-session" } });
    assert(res.status === 200, `GET /api/auth/session returned ${res.status}`);
    assert(res.body?.data?.session == null, `session should be empty: ${res.text}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
