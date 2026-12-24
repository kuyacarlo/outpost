#!/usr/bin/env node
/* Probe: T0-AUTH-HASH
   Claim: Passwords stored as argon2id/bcrypt/scrypt hashes.
   Tier: 0 | Area: auth | applies_if: true
   Run: node tests/readiness/auth-hash.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-HASH";
const { check, finish } = createProbe(ID);

const PLAINTEXT = "ProbePass123!";

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let cookie = "";

try {
  // Precondition: a session to change a password from, on the harness node.
  const login = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: PLAINTEXT }));
  if (login.status !== 200 || !login.session) {
    await failSetup(ID, `admin login returned ${login.status}: ${login.text}`, app);
  }
  cookie = login.session;

  await check("changing a password stores a hash on the user record", async () => {
    const res = await api("/api/settings/password", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `outpost_session=${cookie}` },
      body: JSON.stringify({ password: PLAINTEXT, confirm: PLAINTEXT }),
    });
    assert(res.status === 200, `POST /api/settings/password returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);

    const users = app.kv.get("users", []);
    const admin = users.find((u) => u.username === "admin");
    assert(admin, "admin user is missing from the node store");
    assert(typeof admin.passwordHash === "string" && admin.passwordHash.length > 0, "no passwordHash stored");
    assert(admin.passwordHash !== PLAINTEXT, "the password hash is the plaintext password");
    assert(!JSON.stringify(admin).includes(PLAINTEXT), "the plaintext password is stored on the user record");
    return `stored value: ${admin.passwordHash.slice(0, 24)}${admin.passwordHash.length > 24 ? "…" : ""}`;
  });

  await check("the stored hash is a salted argon2id / bcrypt / scrypt hash", async () => {
    const admin = app.kv.get("users", []).find((u) => u.username === "admin");
    const hash = admin?.passwordHash ?? "";
    assert(hash.length > 0, "no passwordHash stored");
    assert(
      /^\$(argon2id?|scrypt)\$/.test(hash) || /^\$2[aby]?\$\d\d\$/.test(hash),
      `stored value is not an argon2id/bcrypt/scrypt hash: ${hash.slice(0, 40)}${hash.length > 40 ? "…" : ""}`,
    );
  });

  await check("no user record carries a plaintext password field", async () => {
    const users = app.kv.get("users", []);
    assert(Array.isArray(users) && users.length > 0, "node user store is empty");
    const leaked = users.filter((u) => Object.prototype.hasOwnProperty.call(u, "password"));
    assert(leaked.length === 0, `user record(s) with a plaintext password field: ${leaked.map((u) => u.username).join(", ")}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
