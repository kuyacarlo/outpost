#!/usr/bin/env node
/* Probe: T0-AUTH-SESSION
   Claim: Changing a password or disabling a user kills that user's other sessions.
   Tier: 0 | Area: auth | applies_if: true
   Run: node tests/readiness/auth-session.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-SESSION";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

const login = async (username, password) => {
  const res = await api("/api/auth/login", jsonPost("POST", { username, password }));
  assert(res.status === 200, `login ${username} returned ${res.status}: ${res.text}`);
  assert(res.session !== "", `login ${username} set no session cookie`);
  return res.session;
};
const sessionOf = (session) =>
  api("/api/auth/session", { headers: { cookie: `outpost_session=${session}` } });
const assertDead = async (sessions, label) => {
  for (const [i, session] of sessions.entries()) {
    const res = await sessionOf(session);
    assert(res.status === 200, `GET /api/auth/session returned ${res.status}`);
    assert(
      res.body?.data?.session == null,
      `${label}: session ${i + 1} still resolves: ${res.text}`,
    );
  }
};

const ADMIN_PASSWORD = "ProbePass123!";
let adminSessions = [];

try {
  await check("two sign-ins create two live sessions", async () => {
    adminSessions = [await login("admin", ADMIN_PASSWORD), await login("admin", ADMIN_PASSWORD)];
    assert(adminSessions[0] !== adminSessions[1], "both sign-ins returned the same session id");
    for (const session of adminSessions) {
      const res = await sessionOf(session);
      assert(
        res.body?.data?.session?.user?.username === "admin",
        `admin session does not resolve: ${res.text}`,
      );
    }
  });

  await check("disabling a user kills that user's sessions", async () => {
    const admin = adminSessions[0];
    assert(admin, "no admin session to act with");
    const added = await api(
      "/api/settings/users/new/add",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `outpost_session=${admin}` },
        body: JSON.stringify({ username: "probe.session", displayName: "Probe Session", role: "viewer" }),
      },
    );
    assert(added.status === 200, `add user returned ${added.status}: ${added.text}`);

    const sessions = [
      await login("probe.session", "probe-pass"),
      await login("probe.session", "probe-pass"),
    ];
    for (const session of sessions) {
      const res = await sessionOf(session);
      assert(
        res.body?.data?.session?.user?.username === "probe.session",
        `probe.session session does not resolve before disable: ${res.text}`,
      );
    }

    const disabled = await api("/api/settings/users/probe.session/disable", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `outpost_session=${admin}` },
      body: JSON.stringify({ username: "probe.session" }),
    });
    assert(disabled.status === 200, `disable user returned ${disabled.status}: ${disabled.text}`);
    await assertDead(sessions, "disable");
  });

  await check("changing a password kills the user's other sessions", async () => {
    assert(adminSessions.length === 2, "no pair of admin sessions to test with");
    const changed = await api("/api/settings/password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `outpost_session=${adminSessions[0]}`,
      },
      body: JSON.stringify({ password: ADMIN_PASSWORD, confirm: ADMIN_PASSWORD }),
    });
    assert(changed.status === 200, `POST /api/settings/password returned ${changed.status}: ${changed.text}`);
    assert(changed.body?.data?.ok === true, `body: ${changed.text}`);
    await assertDead(adminSessions, "password change");
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
