/* Probe: T0-LEGAL-PRIVACY
   Claim: /privacy page exists with real RA 10173 privacy notice content
   Tier: 0 | Area: legal | applies_if: dev_audience */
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
  console.log("=== T0-LEGAL-PRIVACY: Privacy Notice ===\n");

  // Check privacy.astro passes title to Base layout
  await test("/privacy.astro passes title prop", async () => {
    const pfPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/pages/privacy.astro").pathname;
    const pfContent = await readFile(pfPath, "utf-8");
    if (!pfContent.includes('title="Privacy notice"')) {
      throw new Error("Privacy page does not pass title prop");
    }
  });

  // Check fixture has real email (not [SUPPORT EMAIL])
  await test("Support fixture has real email (not [SUPPORT EMAIL])", async () => {
    const fixturePath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/packages/fixtures/src/settings.ts").pathname;
    const fixtureContent = await readFile(fixturePath, "utf-8");
    if (fixtureContent.includes('[SUPPORT EMAIL]')) {
      throw new Error("Support fixture still contains [SUPPORT EMAIL] placeholder");
    }
  });

  // Check privacy page has DPO contact
  await test("/privacy has DPO contact", async () => {
    const pfPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/pages/privacy.astro").pathname;
    const pfContent = await readFile(pfPath, "utf-8");
    if (!pfContent.includes('Data protection officer')) throw new Error("Missing DPO contact");
  });

  console.log(`\nT0-LEGAL-PRIVACY: ${passed} passed, ${failed} failed out of 4 tests`);
  console.log("========================================\n");
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });