#!/usr/bin/env node
/* Probe: T0-LEGAL-TOS
   Claim: Terms of use exist and are linked from the site footer and the pilot request form.
   Tier: 0 | Area: legal | applies_if: true
   Run: node tests/readiness/legal-links.mjs [tos]
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import { assert, createProbe, failSetup, readRepoFile } from "./lib/harness.mjs";

const ID = "T0-LEGAL-TOS";
const { check, finish } = createProbe(ID);

const TERMS_PAGE = "apps/site/src/pages/terms.astro";
const FOOTER = "apps/site/src/components/Footer.astro";
const PILOT_FORM = "apps/site/src/components/PilotForm.astro";

try {
  await check("the /terms page exists with legal content", async () => {
    const page = readRepoFile(TERMS_PAGE);
    assert(/Terms of use/i.test(page), `${TERMS_PAGE} has no "Terms of use" heading`);
    assert(/class="legal-title"/.test(page), `${TERMS_PAGE} does not render the legal title block`);
  });

  await check("the site footer links to /terms", async () => {
    const footer = readRepoFile(FOOTER);
    assert(/href="\/terms"/.test(footer), `${FOOTER} has no link to /terms`);
  });

  await check("the pilot request form links to /terms", async () => {
    const form = readRepoFile(PILOT_FORM);
    assert(/href="\/terms"/.test(form), `${PILOT_FORM} has no link to /terms`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`);
}

process.exit(finish());
