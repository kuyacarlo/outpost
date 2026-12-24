#!/usr/bin/env node
/* Probe: T0-LEGAL-PRIVACY
   Claim: Privacy notice with real content (pilot-form data, node data stays local, processors,
          retention, DPO contact per RA 10173).
   Tier: 0 | Area: legal | applies_if: true
   Run: node tests/readiness/legal-privacy.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import { assert, createProbe, failSetup, readRepoFile } from "./lib/harness.mjs";

const ID = "T0-LEGAL-PRIVACY";
const { check, finish } = createProbe(ID);

const PAGE = "apps/site/src/pages/privacy.astro";

try {
  const page = readRepoFile(PAGE);

  await check("the /privacy page serves as the privacy notice", async () => {
    assert(/title="Privacy notice"/.test(page), `${PAGE} does not set the "Privacy notice" title`);
    assert(/class="legal-title"/.test(page), `${PAGE} does not render the legal title block`);
  });

  await check("the notice names the pilot-form data it collects", async () => {
    assert(/pilot/i.test(page) && /\bemail\b/i.test(page), `${PAGE} does not say what the pilot form collects`);
  });

  await check("the notice says node data stays local", async () => {
    assert(/stays on your hardware|stays local|never leaves/i.test(page), `${PAGE} does not state that node data stays local`);
  });

  await check("the notice states retention", async () => {
    assert(/retention/i.test(page), `${PAGE} does not state a retention rule`);
  });

  await check("the notice names processors who receive the data", async () => {
    assert(
      /processor|sub-?processor|third[- ]part(y|ies)/i.test(page),
      `${PAGE} names no processor or third party that handles the data`,
    );
  });

  await check("the notice gives a reachable DPO contact", async () => {
    assert(/data protection officer/i.test(page), `${PAGE} does not name a data protection officer`);
    const contact = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(page)?.[0];
    assert(contact, `${PAGE} names the DPO but gives no reachable contact (no email address)`);
    return `contact: ${contact}`;
  });

  await check("the notice cites RA 10173", async () => {
    assert(/10173/.test(page), `${PAGE} does not cite the Philippine Data Privacy Act (RA 10173)`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`);
}

process.exit(finish());
