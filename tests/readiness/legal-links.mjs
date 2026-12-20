/* Probe: T0-LEGAL-TOS
   Claim: /terms page exists and is linked from PilotForm.astro footer
   Tier: 0 | Area: legal | applies_if: dev_audience */
import { createReadStream } from "fs";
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
  console.log("=== T0-LEGAL-TOS: Legal Links ===\n");

  // Check /terms page accessible via Astro server
  await test("/terms route exists in site", async () => {
    const footerPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/components/Footer.astro").pathname;
    const footerContent = await readFile(footerPath, "utf-8");
    if (!footerContent.includes('href="/terms"')) {
      throw new Error("Footer does not link to /terms");
    }
  });

  // Check PilotForm.astro links to /terms
  await test("PilotForm.astro links to /terms", async () => {
    const pfPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/components/PilotForm.astro").pathname;
    const pfContent = await readFile(pfPath, "utf-8");
    if (!pfContent.includes('href="/terms"') && !pfContent.includes('a href="/terms"')) {
      throw new Error("PilotForm.astro does not link to /terms");
    }
  });

  // Check terms.astro has proper content
  await test("/terms.astro has legal content", async () => {
    const termsPath = new URL("file:///home/kaoru/Desktop/sorted/projects/outpost/.worktrees/t_65924035/apps/site/src/pages/terms.astro").pathname;
    const termsContent = await readFile(termsPath, "utf-8");
    if (!termsContent.includes('<h1 class="legal-title">')) {
      throw new Error("Terms page missing legal title");
    }
  });

  console.log(`\nT0-LEGAL-TOS: ${passed} passed, ${failed} failed out of 3 tests`);
  console.log("========================================\n");
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error(e); process.exit(1); });