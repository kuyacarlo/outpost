#!/usr/bin/env node
/* Probe: T0-OPS-SETTINGS
   Claim: Users can change their display name AND password.
   Tier: 0 | Area: ops | applies_if: true | partial_ok: true
   Run: node tests/readiness/account-settings.mjs
   Exit: 0 PASS | 1 FAIL | 3 PARTIAL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-OPS-SETTINGS";
const { check, finish } = createProbe(ID, { partialOk: true });

const OLD_PASSWORD = "ProbePass123!";
const NEW_PASSWORD = "ProbePass456!";
const NEW_DISPLAY_NAME = "Probe Operator";

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let session = "";

const asUser = (init) => ({
  ...init,
  headers: { "content-type": "application/json", cookie: `outpost_session=${session}` },
});

try {
  await check("a signed-in user can change their display name", async () => {
    const login = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: OLD_PASSWORD }));
    assert(login.status === 200 && login.session !== "", `login returned ${login.status}: ${login.text}`);
    session = login.session;
    const res = await api(
      "/api/settings/display-name",
      asUser({ method: "POST", body: JSON.stringify({ displayName: NEW_DISPLAY_NAME }) }),
    );
    assert(res.status === 200, `POST /api/settings/display-name returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
  });

  await check("the new display name is stored on the user record", async () => {
    const res = await api("/api/settings/users");
    assert(res.status === 200, `GET /api/settings/users returned ${res.status}: ${res.text}`);
    const admin = (res.body?.data ?? []).find((u) => u.username === "admin");
    assert(admin, "admin is missing from the users list");
    assert(admin.displayName === NEW_DISPLAY_NAME, `displayName is ${JSON.stringify(admin.displayName)}`);
  });

  await check("a signed-in user can change their password", async () => {
    const res = await api(
      "/api/settings/password",
      asUser({ method: "POST", body: JSON.stringify({ password: NEW_PASSWORD, confirm: NEW_PASSWORD }) }),
    );
    assert(res.status === 200, `POST /api/settings/password returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
  });

  await check("the new password is stored as a hash, not plaintext", async () => {
    const admin = app.kv.get("users", []).find((u) => u.username === "admin");
    assert(admin, "admin is missing from the node store");
    const hash = admin.passwordHash ?? "";
    assert(hash !== "", "no passwordHash was stored for the new password");
    assert(hash !== NEW_PASSWORD, "the new password is stored in plaintext");
    assert(!JSON.stringify(admin).includes(NEW_PASSWORD), "the new password appears on the user record");
  });

  await check("the new password signs in", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: NEW_PASSWORD }));
    assert(res.status === 200, `login with the new password returned ${res.status}: ${res.text}`);
    assert(res.session !== "", "login with the new password set no session cookie");
  });

  await check("the old password no longer signs in", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: OLD_PASSWORD }));
    assert(
      res.status >= 400,
      `the old password still signs in after the change: HTTP ${res.status}${res.session ? " with a session cookie" : ""}`,
    );
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
