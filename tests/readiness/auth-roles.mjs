#!/usr/bin/env node
/* Probe: T0-AUTH-ROLES
   Claim: Non-admins cannot change modules, updates, users, API tokens, deletion or data
          policies (API returns 403).
   Tier: 0 | Area: auth | applies_if: has_teams
   Run: node tests/readiness/auth-roles.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-ROLES";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let editor = "";
let admin = "";

const withSession = (session, init) => ({
  ...init,
  headers: { "content-type": "application/json", cookie: `outpost_session=${session}` },
});
const expectForbidden = (res, what) =>
  assert(
    res.status === 403,
    `${what}: expected 403 for a non-admin, got ${res.status}: ${res.text}`,
  );

try {
  // Fixture user "ana" is an editor; "admin" is the admin.
  await check("an editor can sign in", async () => {
    const res = await api("/api/auth/login", jsonPost("POST", { username: "ana", password: "probe-pass" }));
    assert(res.status === 200, `POST /api/auth/login returned ${res.status}: ${res.text}`);
    assert(res.session !== "", "login did not set a session cookie");
    editor = res.session;
  });

  await check("a non-admin cannot change modules", async () => {
    const res = await api(
      "/api/settings/modules/notebooks",
      withSession(editor, { method: "PATCH", body: JSON.stringify({ enabled: false }) }),
    );
    expectForbidden(res, "PATCH /api/settings/modules/notebooks");
  });

  await check("a non-admin cannot add users", async () => {
    const res = await api(
      "/api/settings/users/new/add",
      withSession(editor, {
        method: "POST",
        body: JSON.stringify({ username: "probe.forbidden", displayName: "Probe Forbidden", role: "viewer" }),
      }),
    );
    expectForbidden(res, "POST /api/settings/users/new/add");
  });

  await check("a non-admin cannot create API tokens", async () => {
    const res = await api(
      "/api/settings/api-tokens",
      withSession(editor, {
        method: "POST",
        body: JSON.stringify({ name: "probe-token", scopes: ["read"] }),
      }),
    );
    expectForbidden(res, "POST /api/settings/api-tokens");
  });

  await check("a non-admin cannot delete data", async () => {
    const res = await api(
      "/api/settings/delete-data",
      withSession(editor, {
        method: "DELETE",
        body: JSON.stringify({ target: "dataset · raw.survey_responses" }),
      }),
    );
    expectForbidden(res, "DELETE /api/settings/delete-data");
  });

  await check("an unauthenticated caller cannot change modules", async () => {
    const res = await api("/api/settings/modules/notebooks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    assert(
      res.status === 401 || res.status === 403,
      `PATCH /api/settings/modules/notebooks without a session: expected 401/403, got ${res.status}: ${res.text}`,
    );
  });

  await check("an admin can change modules", async () => {
    const login = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: "probe-pass" }));
    assert(login.status === 200 && login.session !== "", `admin login failed: ${login.status}: ${login.text}`);
    admin = login.session;
    const res = await api(
      "/api/settings/modules/notebooks",
      withSession(admin, { method: "PATCH", body: JSON.stringify({ enabled: true }) }),
    );
    assert(res.status === 200, `admin PATCH /api/settings/modules/notebooks returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.enabled === true, `body: ${res.text}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
