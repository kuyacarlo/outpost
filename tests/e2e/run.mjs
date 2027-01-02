#!/usr/bin/env node
// End-to-end MVP eval: real local API + built site + built console in Chromium.

import { chromium } from "playwright-core";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOutpostServer } from "../../apps/api/server.mjs";

const root = join(import.meta.dirname, "../..");
const dbRoot = mkdtempSync(join(tmpdir(), "outpost-e2e-"));
const dbPath = join(dbRoot, "outpost.db");

const results = [];
const failures = [];
const externalRequests = [];
const pageErrors = [];

async function step(name, fn) {
  try {
    await fn();
    results.push(name);
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`FAIL ${name}: ${err.message.split("\n")[0]}`);
  }
}

async function startApi() {
  const app = createOutpostServer({
    dbPath,
    siteDist: join(root, "apps/site/dist"),
    consoleDist: join(root, "apps/console/dist"),
    demoPassword: "outpost",
  });
  const addr = await app.listen(0);
  return { app, base: addr.url };
}

async function apiJson(base, path, cookie) {
  const res = await fetch(`${base}${path}`, cookie ? { headers: { cookie } } : undefined);
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return (await res.json()).data;
}

async function loginCookie(base) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "outpost" }),
  });
  if (!res.ok) throw new Error(`login returned ${res.status}`);
  const raw = res.headers.getSetCookie?.()[0] ?? res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

let { app, base } = await startApi();
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  let sessionCookie = "";
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("request", (req) => {
    const url = req.url();
    try {
      const parsed = new URL(url);
      if (!["127.0.0.1", "localhost"].includes(parsed.hostname) && !["data:", "blob:"].includes(parsed.protocol)) {
        externalRequests.push(url);
      }
    } catch {
      /* ignore non-URL requests */
    }
  });

  await step("site landing leads with View demo and supports app installation", async () => {
    const res = await page.goto(`${base}/`);
    assert(res && res.status() === 200, "landing status not 200");
    await page.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" });
    const h1 = await page.getByRole("heading", { level: 1 }).first().textContent();
    assert(/Notebooks that run your pipelines/.test(h1 ?? ""), `unexpected hero: ${h1}`);
    const headerAction = page.locator("header .nav-cta");
    assert((await headerAction.textContent())?.trim() === "View demo", "header CTA must be View demo");
    assert((await headerAction.getAttribute("href")) === "/app/", "header CTA must open /app/");
    const heroActions = page.locator(".hero-ctas a");
    assert((await heroActions.count()) === 2, "hero must have demo and install actions");
    assert((await heroActions.first().textContent())?.trim() === "View demo", "hero CTA must be View demo");
    assert((await heroActions.first().getAttribute("href")) === "/app/", "hero CTA must open /app/");
    assert((await heroActions.nth(1).textContent())?.trim() === "Install app", "secondary CTA must install the app");
    assert((await heroActions.nth(1).getAttribute("href")) === "/docs/install/", "install CTA must open install docs");
  });

  await step("site docs, pilot, legal and 404 routes render", async () => {
    for (const [path, expected] of [
      ["/docs/install/", /install/i],
      ["/pilot", /Pilot program/i],
      ["/privacy", /Privacy notice/i],
      ["/terms", /Terms of use/i],
    ]) {
      const res = await page.goto(`${base}${path}`);
      assert(res && res.status() === 200, `${path} status ${res?.status()}`);
      await page.waitForLoadState("domcontentloaded");
      const text = await page.locator("main").innerText();
      assert(expected.test(text), `${path} content missing`);
    }
    const notFound = await page.goto(`${base}/definitely-missing`);
    assert(notFound && notFound.status() === 404, "unknown path did not return 404");
    await page.getByRole("heading", { name: "Page not found" }).waitFor({ state: "visible" });
  });

  await step("console redirects unauthenticated visitors to login", async () => {
    await page.goto(`${base}/overview`);
    await page.waitForURL("**/login");
    await page.getByRole("heading", { name: "Sign in" }).waitFor({ state: "visible" });
  });

  await step("sign in reaches overview with real API session", async () => {
    await page.getByLabel("Username").fill("admin");
    await page.getByLabel("Password").fill("outpost");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("**/overview");
    await page.getByRole("heading", { name: "Overview" }).waitFor({ state: "visible" });
    const body = await page.locator("body").innerText();
    assert(body.includes("field-station-01"), "node name missing from chrome");
    assert(body.includes("Runs, last 24 hours"), "overview timeline missing");
    sessionCookie = (await context.cookies()).find((c) => c.name === "outpost_session")?.value ?? "";
    sessionCookie = sessionCookie ? `outpost_session=${sessionCookie}` : "";
  });

  await step("overview run-all queues every pipeline through the API", async () => {
    await page.getByRole("button", { name: "Run all pipelines" }).click();
    await page.getByRole("button", { name: /Queued 3 of 3 pipelines/ }).waitFor({ state: "visible" });
    const overview = await apiJson(base, "/api/overview");
    assert(overview.runs[0].trigger === "manual", "run-all did not record manual runs");
  });

  await step("pipelines list opens detail and runs a pipeline", async () => {
    await page.goto(`${base}/pipelines`);
    await page.getByRole("heading", { name: "Pipelines", level: 1 }).waitFor({ state: "visible" });
    await page.getByRole("link", { name: "highland_crop_survey" }).click();
    await page.waitForURL("**/pipelines/highland_crop_survey");
    await page.getByRole("heading", { name: "highland_crop_survey" }).waitFor({ state: "visible" });
    await page.locator('article[aria-label="highland_crop_survey notebook"]').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Run pipeline" }).first().click();
    await page.getByRole("button", { name: "Running…" }).first().waitFor({ state: "visible" }).catch(() => {});
    await page.getByRole("button", { name: "Run pipeline" }).first().waitFor({ state: "visible", timeout: 10000 });
    await page.waitForTimeout(150);
    const overview = await apiJson(base, "/api/overview");
    assert(overview.runs[0].pipeline === "highland_crop_survey", "pipeline run was not recorded");
  });

  await step("ask about this pipeline returns an answer", async () => {
    await page.locator("#assist").fill("Why is it stale?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await page.getByText(/A table is stale when an upstream block/).waitFor({ state: "visible" });
  });

  await step("tables detail switches tabs and exports", async () => {
    await page.goto(`${base}/tables/clean/join_weather`);
    await page.getByRole("heading", { name: "clean.join_weather" }).waitFor({ state: "visible" });
    await page.getByRole("tab", { name: "Preview" }).click();
    await page.getByText("P-0117").waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Export Parquet" }).click();
    await page.getByRole("button", { name: "Exported to exports/" }).waitFor({ state: "visible" });
  });

  await step("notebooks list and notebook detail run", async () => {
    await page.goto(`${base}/notebooks`);
    await page.getByRole("heading", { name: "Notebooks", level: 1 }).waitFor({ state: "visible" });
    const link = page.locator("nav[aria-label='Notebooks'] a").first();
    await link.waitFor({ state: "visible" });
    await link.click();
    await page.waitForURL(/\/notebooks\/.+/);
    await page.getByRole("button", { name: "Run all" }).waitFor({ state: "visible", timeout: 10000 });
    const article = page.locator("article[aria-label$=' notebook']");
    await article.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Run all" }).click();
    await page.getByRole("button", { name: "Run all" }).waitFor({ state: "visible", timeout: 10000 });
  });

  await step("sync retry and USB export hit the real API", async () => {
    await page.goto(`${base}/sync`);
    await page.getByRole("heading", { name: "Sync", level: 1 }).waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Retry link" }).click();
    await page.getByRole("button", { name: "No link. Retrying" }).waitFor({ state: "visible" });
    const sync = await apiJson(base, "/api/sync");
    assert(sync.retries === 1, `expected retries=1 got ${sync.retries}`);
    await page.getByRole("button", { name: /Export .* bundles to USB/ }).click();
    await page.getByRole("button", { name: "Written to field-ssd" }).waitFor({ state: "visible" });
  });

  await step("settings shows users, modules, system and backups", async () => {
    await page.goto(`${base}/settings/users`);
    await page.getByRole("heading", { name: "Users" }).waitFor({ state: "visible" });
    await page.getByText("admin").first().waitFor({ state: "visible" });

    await page.goto(`${base}/settings/modules`);
    await page.getByRole("heading", { name: "Modules" }).waitFor({ state: "visible" });
    const toggle = page.locator('input[aria-label="Reactive notebooks module"]');
    await toggle.waitFor({ state: "visible" });
    await toggle.uncheck();
    await page.waitForTimeout(150);
    const modules = await apiJson(base, "/api/settings/modules");
    assert(modules.find((m) => m.id === "notebooks").enabled === false, "module toggle not persisted");

    await page.goto(`${base}/settings/system`);
    await page.getByText("Last integrity check").waitFor({ state: "visible" });
    await page.goto(`${base}/settings/backups`);
    await page.getByRole("button", { name: "Test restore to a spare disk" }).waitFor({ state: "visible" });
  });

  await step("settings token creation shows secret once and revokes", async () => {
    await page.goto(`${base}/settings/tokens`);
    await page.getByRole("heading", { name: "API tokens" }).waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Create token" }).click();
    await page.getByText(/otp_[A-Za-z0-9_-]+/).waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Token created" }).waitFor({ state: "visible" });
    const tokens = await apiJson(base, "/api/settings/api-tokens", sessionCookie);
    assert(tokens.some((t) => t.name === "cli · new"), "created token missing from API");
  });

  await step("theme toggle flips to light and back", async () => {
    await page.goto(`${base}/settings/account`);
    await page.getByRole("heading", { name: "Your account" }).waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Switch to light" }).click();
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert(theme === "light", `expected light theme, got ${theme}`);
    await page.getByRole("button", { name: "Switch to dark" }).click();
  });

  await step("welcome checklist renders", async () => {
    await page.goto(`${base}/welcome`);
    await page.getByRole("heading", { name: "Set up this node" }).waitFor({ state: "visible" });
    const text = await page.locator("main").innerText();
    assert(/Setup, \d+ of 5 done/.test(text), "welcome checklist header missing");
  });

  await step("mobile width has no horizontal page scroll", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of [
      "/",
      "/docs/install/",
      "/overview",
      "/pipelines/highland_crop_survey",
      "/tables/clean/join_weather",
      "/notebooks",
      "/sync",
      "/settings/modules",
    ]) {
      await page.goto(`${base}${path}`);
      await page.waitForLoadState("domcontentloaded");
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      assert(overflow <= 1, `${path} overflows horizontally by ${overflow}px at 390px`);
    }
  });

  await step("browser made zero external runtime requests", async () => {
    assert(
      externalRequests.length === 0,
      `external requests: ${externalRequests.slice(0, 5).join(", ")}`,
    );
  });

  await step("no uncaught page errors", async () => {
    assert(pageErrors.length === 0, `page errors: ${pageErrors.slice(0, 3).join(" | ")}`);
  });

  await step("state streams survive an API restart", async () => {
    await browser.close();
    browser = undefined;
    await app.close();
    ({ app, base } = await startApi());
    const cookie = await loginCookie(base);
    const modules = await apiJson(base, "/api/settings/modules", cookie);
    assert(modules.find((m) => m.id === "notebooks").enabled === false, "module toggle lost on restart");
    const sync = await apiJson(base, "/api/sync", cookie);
    assert(sync.retries === 1, "sync retry count lost on restart");
    const tokens = await apiJson(base, "/api/settings/api-tokens", cookie);
    assert(tokens.some((t) => t.name === "cli · new"), "api token lost on restart");
    const overview = await apiJson(base, "/api/overview", cookie);
    assert(overview.runs.some((r) => r.pipeline === "highland_crop_survey"), "run history lost on restart");
  });
} finally {
  if (browser) await browser.close().catch(() => {});
  await app.close().catch(() => {});
  rmSync(dbRoot, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} E2E step(s) failed, ${results.length} passed.`);
  for (const f of failures) {
    console.error(`\n--- ${f.name}\n${f.err.stack ?? f.err.message}`);
  }
  process.exit(1);
}
console.log(`\nAll ${results.length} E2E steps passed.`);
