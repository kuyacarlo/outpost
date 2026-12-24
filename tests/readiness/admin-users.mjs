#!/usr/bin/env node
/* Probe: T1-ADMIN-USERS
   Claim: Admin can add, disable and reset users.
   Tier: 1 | Area: admin | applies_if: has_teams | partial_ok: true
   Run: node tests/readiness/admin-users.mjs
   Exit: 0 PASS | 1 FAIL | 3 PARTIAL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T1-ADMIN-USERS";
const { check, finish } = createProbe(ID, { partialOk: true });

const USERNAME = "probe.operator";
const PASSWORD = "ProbePass123!";

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let admin = "";

const asAdmin = (init) => ({
  ...init,
  headers: { "content-type": "application/json", cookie: `outpost_session=${admin}` },
});
const listUsers = () => api("/api/settings/users", { headers: { cookie: `outpost_session=${admin}` } });

try {
  await check("an admin can list users", async () => {
    const login = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: PASSWORD }));
    assert(login.status === 200 && login.session !== "", `admin login returned ${login.status}: ${login.text}`);
    admin = login.session;
    const res = await listUsers();
    assert(res.status === 200, `GET /api/settings/users returned ${res.status}: ${res.text}`);
    const users = res.body?.data ?? [];
    assert(Array.isArray(users) && users.length > 0, `users list is empty: ${res.text}`);
    const self = users.find((u) => u.username === "admin");
    assert(self?.role === "admin", `admin account is not listed as admin: ${JSON.stringify(self)}`);
  });

  await check("an admin can add a user", async () => {
    const res = await api(
      "/api/settings/users/new/add",
      asAdmin({
        method: "POST",
        body: JSON.stringify({ username: USERNAME, displayName: "Probe Operator", role: "member" }),
      }),
    );
    assert(res.status === 200, `POST /api/settings/users/new/add returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    const listed = ((await listUsers()).body?.data ?? []).find((u) => u.username === USERNAME);
    assert(listed, `added user ${USERNAME} is missing from the users list`);
  });

  await check("a duplicate username is rejected", async () => {
    const res = await api(
      "/api/settings/users/new/add",
      asAdmin({
        method: "POST",
        body: JSON.stringify({ username: USERNAME, displayName: "Probe Duplicate", role: "member" }),
      }),
    );
    assert(res.status === 409, `expected 409 for a duplicate username, got ${res.status}: ${res.text}`);
  });

  await check("an admin can disable a user", async () => {
    const res = await api(
      `/api/settings/users/${USERNAME}/disable`,
      asAdmin({ method: "POST", body: JSON.stringify({ username: USERNAME }) }),
    );
    assert(res.status === 200, `POST /api/settings/users/${USERNAME}/disable returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    const listed = ((await listUsers()).body?.data ?? []).find((u) => u.username === USERNAME);
    assert(listed?.status === "disabled", `user status is ${JSON.stringify(listed?.status)}`);
  });

  await check("a disabled user can no longer sign in", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: USERNAME, password: PASSWORD }));
    assert(
      res.status >= 400,
      `disabled user signed in: HTTP ${res.status}${res.session ? " with a session cookie" : ""}`,
    );
  });

  await check("an admin can issue a reset code for a user", async () => {
    const res = await api(
      `/api/settings/users/${USERNAME}/reset-code`,
      asAdmin({ method: "POST", body: JSON.stringify({ username: USERNAME }) }),
    );
    assert(res.status === 200, `POST /api/settings/users/${USERNAME}/reset-code returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    assert(typeof res.body?.data?.code === "string" && res.body.data.code !== "", `no code in response: ${res.text}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
