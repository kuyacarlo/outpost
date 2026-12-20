/* Probe: T0-OPS-SUPPORT
   Claim: Support link visible on site + console header; offline variant shows contact + diagnostics export
   Tier: 0 | Area: ops | applies_if: dev_audience */
import { readFile } from "fs/promises";

const fs = await import("fs");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL: ${name} — ${e.message}`);
  }
}

async function run() {
  console.log("=== T0-OPS-SUPPORT: Support Link ===\n");

  // Check site footer has support link
  await test("Site footer has support link", async () => {
    const footerPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/components/Footer.astro").pathname;
    const footerContent = await readFile(footerPath, "utf-8");
    if (!footerContent.includes('href="/pilot"')) {
      throw new Error("Footer does not link to /pilot");
    }
  });

  // Check console has support link in header
  await test("Console header has support link", async () => {
    const appshellPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/components/AppShell.tsx").pathname;
    const appshellContent = await readFile(appshellPath, "utf-8");
    if (!appshellContent.includes('/settings/support')) {
      throw new Error("Console AppShell does not have /settings/support link");
    }
  });

  // Check console has export diagnostics feature
  await test("Console error page has diagnostics export", async () => {
    const error500Path = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/routes/Error500.tsx").pathname;
    const error500Content = await readFile(error500Path, "utf-8");
    if (!error500Content.includes('exportDiagnostics')) {
      throw new Error("Error500 page missing diagnostics export");
    }
  });

  // Check [SUPPORT EMAIL] placeholder is replaced
  await test("Support contact not [SUPPORT EMAIL]", async () => {
    // Check console AppShell
    const appshellPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/components/AppShell.tsx").pathname;
    const appshellContent = await readFile(appshellPath, "utf-8");
    if (appshellContent.includes('[SUPPORT EMAIL]')) {
      throw new Error("Console still has [SUPPORT EMAIL] placeholder");
    }
    // Check fixtures
    const fixturePath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/packages/fixtures/src/settings.ts").pathname;
    const fixtureContent = await readFile(fixturePath, "utf-8");
    if (fixtureContent.includes('[SUPPORT EMAIL]')) {
      throw new Error("Fixtures still have [SUPPORT EMAIL] placeholder");
    }
  });

  console.log(`\nT0-OPS-SUPPORT: ${passed} passed, ${failed} failed out of 4 tests`);
  console.log("========================================\n");
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });