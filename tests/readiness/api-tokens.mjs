#!/usr/bin/env node
/* Probe: T0-AUTH-TOKENS
   Claim: API tokens are stored hashed, shown once, scoped (read / run / admin), and stop
          working immediately when revoked.
   Tier: 0 | Area: auth | applies_if: dev_audience
   Run: node tests/readiness/api-tokens.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-AUTH-TOKENS";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let admin = "";
let tokenId = "";
let tokenSecret = "";

const createToken = (name, scopes) =>
  api("/api/settings/api-tokens", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `outpost_session=${admin}` },
    body: JSON.stringify({ name, scopes }),
  });
const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` } });

try {
  // Precondition: an admin session to manage tokens from.
  const login = await api("/api/auth/login", jsonPost("POST", { username: "admin", password: "probe-pass" }));
  if (login.status !== 200 || !login.session) {
    await failSetup(ID, `admin login returned ${login.status}: ${login.text}`, app);
  }
  admin = login.session;

  await check("a scoped token is created and its secret is returned once", async () => {
    const res = await createToken("probe-cli", ["read", "run"]);
    assert(res.status === 200, `POST /api/settings/api-tokens returned ${res.status}: ${res.text}`);
    const token = res.body?.data ?? {};
    tokenId = token.id ?? "";
    tokenSecret = token.secret ?? "";
    assert(tokenId !== "", `token has no id: ${res.text}`);
    assert(tokenSecret !== "", `token secret was not returned on creation: ${res.text}`);
    assert(Array.isArray(token.scopes) && token.scopes.includes("read") && token.scopes.includes("run"),
      `token scopes are not read+run: ${JSON.stringify(token.scopes)}`);
    assert(token.revoked === false, `new token is already revoked: ${res.text}`);
  });

  await check("the token list never returns the secret again", async () => {
    const res = await api("/api/settings/api-tokens", {
      headers: { cookie: `outpost_session=${admin}` },
    });
    assert(res.status === 200, `GET /api/settings/api-tokens returned ${res.status}: ${res.text}`);
    const listed = (res.body?.data ?? []).find((t) => t.id === tokenId);
    assert(listed, `created token ${tokenId} is missing from the list`);
    assert(!Object.prototype.hasOwnProperty.call(listed, "secret"),
      `GET /api/settings/api-tokens leaks the secret for ${listed.id}`);
  });

  await check("the node stores the token hashed, not in plaintext", async () => {
    assert(tokenSecret !== "", "no secret to look for");
    const stored = JSON.stringify(app.kv.get("apiTokens", []));
    assert(!stored.includes(tokenSecret), "the plaintext token secret is stored in the node's token store");
  });

  await check("a revoked token stops working immediately", async () => {
    assert(tokenId !== "" && tokenSecret !== "", "no token to revoke");
    const revoked = await api(`/api/settings/api-tokens/${tokenId}/revoke`, {
      method: "POST",
      headers: { cookie: `outpost_session=${admin}` },
    });
    assert(revoked.status === 200, `POST /api/settings/api-tokens/${tokenId}/revoke returned ${revoked.status}: ${revoked.text}`);
    assert(revoked.body?.data?.revoked === true, `token was not marked revoked: ${revoked.text}`);

    // A revoked token must not authenticate against any API endpoint.
    assert(
      /^[!-~]+$/.test(tokenSecret),
      `the issued token secret cannot be sent as a bearer credential: ${JSON.stringify(tokenSecret)} (non-ASCII, looks like a display mask)`,
    );
    const used = await api("/api/pipelines", bearer(tokenSecret));
    assert(
      used.status === 401 || used.status === 403,
      `revoked token still authenticated GET /api/pipelines: HTTP ${used.status}`,
    );
  });

  await check("a read-only token cannot write admin settings", async () => {
    const created = await createToken("probe-readonly", ["read"]);
    assert(created.status === 200, `POST /api/settings/api-tokens returned ${created.status}: ${created.text}`);
    const secret = created.body?.data?.secret ?? "";
    assert(secret !== "", `token secret was not returned: ${created.text}`);
    assert(
      /^[!-~]+$/.test(secret),
      `the issued token secret cannot be sent as a bearer credential: ${JSON.stringify(secret)} (non-ASCII, looks like a display mask)`,
    );
    const res = await api("/api/settings/modules/notebooks", {
      method: "PATCH",
      headers: { "content-type": "application/json", ...bearer(secret).headers },
      body: JSON.stringify({ enabled: false }),
    });
    assert(
      res.status === 401 || res.status === 403,
      `read-only token changed a module setting: HTTP ${res.status}: ${res.text}`,
    );
  });

  await check("revocation is recorded on the token record", async () => {
    const res = await api("/api/settings/api-tokens", {
      headers: { cookie: `outpost_session=${admin}` },
    });
    const listed = (res.body?.data ?? []).find((t) => t.id === tokenId);
    assert(listed?.revoked === true, `revoked token is listed as revoked=${listed?.revoked}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
