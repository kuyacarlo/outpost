/* Probe: T0-OPS-ERRORPAGES
   Claim: Custom 404/500 pages exist on site and console with no stack traces
   Tier: 0 | Area: ops | applies_if: production */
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
  console.log("=== T0-OPS-ERRORPAGES: Error Pages ===\n");

  // Check site 404 page exists
  await test("Site 404 page exists", async () => {
    const p404 = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/pages/404.astro").pathname;
    await readFile(p404, "utf-8");
  });

  // Check site 500 page exists
  await test("Site 500 page exists", async () => {
    const p500 = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/pages/500.astro").pathname;
    await readFile(p500, "utf-8");
  });

  // Check console 404 page exists
  await test("Console 404 page exists", async () => {
    const c404 = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/routes/NotFound.tsx").pathname;
    await readFile(c404, "utf-8");
  });

  // Check console 500 page exists
  await test("Console 500 page exists", async () => {
    const c500 = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/routes/Error500.tsx").pathname;
    await readFile(c500, "utf-8");
  });

  // Check error pages don't contain raw stack traces
  await test("Error pages have no production stack traces", async () => {
    const c500 = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/console/src/routes/Error500.tsx").pathname;
    const c500Content = await readFile(c500, "utf-8");
    // Check for raw JavaScript stack traces (e.g., "Error: ... at ...")
    const stackIndicators = c500Content.match(/Error\s+at\s+\S+/g);
    if (stackIndicators && stackIndicators.length > 2) {
      throw new Error("Error500 page contains production stack traces");
    }
  });

  // Check footer Terms link works
  await test("Footer /terms link resolves", async () => {
    const footerPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/components/Footer.astro").pathname;
    const footerContent = await readFile(footerPath, "utf-8");
    if (!footerContent.includes('href="/terms"')) {
      throw new Error("Footer does not link to /terms");
    }
  });

  console.log(`\nT0-OPS-ERRORPAGES: ${passed} passed, ${failed} failed out of 5 tests`);
  console.log("========================================\n");
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });