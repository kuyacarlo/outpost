#!/usr/bin/env node
/* Probe: T0-SEC-OUTPUT
   Claim: Cell outputs that contain HTML or JS render in a sandboxed iframe with no access
          to the console's origin, cookies or API token.
   Tier: 0 | Area: security | applies_if: true | fix_policy: ask | confidence: deterministic
   Run: node tests/readiness/output-sandbox.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR (sources could not be read) */

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE_DIRS = [join(ROOT, "apps/console/src"), join(ROOT, "packages/ui/src")];
const FIXTURE_TYPES = join(ROOT, "packages/fixtures/src/types.ts");
const FIXTURE_DIR = join(ROOT, "packages/fixtures/src");

// Tokens that would hand an iframe the console's origin, cookies or API token, or let it
// navigate/escape its frame. allow-scripts on its own keeps an opaque origin.
const FORBIDDEN_SANDBOX = [
  "allow-same-origin",
  "allow-top-navigation",
  "allow-top-navigation-by-user-activation",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-modals",
  "allow-downloads",
  "allow-pointer-lock",
  "allow-storage-access-by-user-activation",
];

// Ways HTML/JS output could reach the console document without an iframe.
const RAW_HTML_SINKS =
  /dangerouslySetInnerHTML|innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|document\.write\s*\(/;

let passed = 0;
let failed = 0;
const ok = (n, name) => {
  passed++;
  console.log(`ok ${n} - ${name}`);
};
const fail = (n, name, why) => {
  failed++;
  console.log(`FAIL ${n} - ${name}: ${why}`);
};
async function check(n, name, fn) {
  try {
    const note = await fn();
    ok(n, name);
    if (note) console.log(`  ${note}`);
  } catch (e) {
    fail(n, name, e.message);
  }
}
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

// ---------- source loading ----------
function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

/** Pull each `<iframe ...>` JSX tag out of a source file (brace/quote aware). */
function iframeTags(text) {
  const tags = [];
  const re = /<iframe\b/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    let i = m.index + "<iframe".length;
    let depth = 0;
    let quote = null;
    while (i < text.length) {
      const ch = text[i];
      if (quote) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
      } else if (ch === ">" && depth === 0) {
        break;
      }
      i++;
    }
    tags.push(text.slice(m.index, Math.min(i + 1, text.length)));
  }
  return tags;
}

function sandboxValues(tag) {
  const out = [];
  const re = /\bsandbox\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\}|\{([^}]*)\})/g;
  let m;
  while ((m = re.exec(tag)) !== null) {
    out.push({ literal: m[1] ?? m[2] ?? m[3] ?? null, expr: m[4] ?? null });
  }
  return out;
}

const sources = SOURCE_DIRS.flatMap(walk);
assert(sources.length > 0, "no console/ui sources found");

let typeFiles = [];

async function setup() {
  assert(existsSync(FIXTURE_TYPES), `missing fixture types at ${relative(ROOT, FIXTURE_TYPES)}`);
  typeFiles = sources.map((path) => ({ path, text: readFileSync(path, "utf8") }));
  typeFiles.push({ path: FIXTURE_TYPES, text: readFileSync(FIXTURE_TYPES, "utf8") });
}

// ---------- checks ----------
let n = 0;

async function run() {
  console.log("=== T0-SEC-OUTPUT: HTML/JS cell outputs render in a sandboxed iframe ===\n");

  // The output contract must model HTML/JS outputs and ship a fixture sample.
  let htmlVariant = null;
  await check(++n, "output contract and fixtures model an HTML/JS cell output", async () => {
    const types = readFileSync(FIXTURE_TYPES, "utf8");
    const variant = /\btype\s*:\s*["']([\w-]*(?:html|iframe|rich|dom)[\w-]*)["']/i.exec(types);
    assert(
      variant,
      "packages/fixtures/src/types.ts CellOutput union has no html/iframe output variant",
    );
    htmlVariant = variant[1];
    const samples = walk(FIXTURE_DIR)
      .filter((f) => f !== FIXTURE_TYPES)
      .filter((f) => new RegExp(`type\\s*:\\s*["']${htmlVariant}["']`).test(readFileSync(f, "utf8")));
    assert(
      samples.length > 0,
      `no fixture cell output uses type "${htmlVariant}" (no HTML/JS output sample to render)`,
    );
    return `variant "${htmlVariant}" sampled in ${samples.map((f) => relative(ROOT, f)).join(", ")}`;
  });

  // HTML/JS outputs must be mounted in an iframe, never inline in the console document.
  const found = [];
  for (const file of typeFiles) {
    if (file.path === FIXTURE_TYPES) continue;
    for (const tag of iframeTags(file.text)) {
      found.push({ file: relative(ROOT, file.path), tag });
    }
  }

  await check(++n, "HTML/JS cell outputs are mounted in an iframe", async () => {
    assert(found.length > 0, "no <iframe> renderer exists in apps/console/src or packages/ui/src");
    const renderers = [...new Set(found.map((f) => f.file))];
    return `iframe renderer(s): ${renderers.join(", ")}`;
  });

  await check(++n, "every output iframe is sandboxed without same-origin access", async () => {
    assert(found.length > 0, "no output iframe to inspect");
    for (const { file, tag } of found) {
      const values = sandboxValues(tag);
      assert(values.length > 0, `${file}: iframe has no sandbox attribute`);
      for (const { literal, expr } of values) {
        assert(
          literal !== null || expr !== null,
          `${file}: sandbox attribute is not an inspectable value`,
        );
        if (literal === null) {
          // Dynamic value: the file must not build one containing a forbidden token.
          const fileText = typeFiles.find((f) => relative(ROOT, f.path) === file).text;
          for (const token of FORBIDDEN_SANDBOX) {
            assert(
              !new RegExp(`["'\`][^"'\`]*${token}[^"'\`]*["'\`]`).test(fileText),
              `${file}: sandbox expression builds forbidden token ${token}`,
            );
          }
          continue;
        }
        const tokens = literal.split(/\s+/).filter(Boolean);
        for (const token of FORBIDDEN_SANDBOX) {
          assert(!tokens.includes(token), `${file}: iframe sandbox grants ${token}`);
        }
      }
    }
    return `inspected ${found.length} iframe(s)`;
  });

  await check(++n, "output iframe content is passed via srcDoc, not a console-origin URL", async () => {
    assert(found.length > 0, "no output iframe to inspect");
    for (const { file, tag } of found) {
      assert(/\bsrcDoc\s*=|\bsrcdoc\s*=/i.test(tag), `${file}: iframe has no srcDoc content`);
      assert(!/\bsrc\s*=/.test(tag), `${file}: iframe navigates a src URL instead of srcDoc`);
    }
  });

  await check(++n, "cell output is never injected into the console DOM as raw HTML", async () => {
    const hits = [];
    for (const file of typeFiles) {
      if (file.path === FIXTURE_TYPES) continue;
      const m = RAW_HTML_SINKS.exec(file.text);
      if (m) hits.push(`${relative(ROOT, file.path)}: ${m[0]}`);
    }
    assert(hits.length === 0, `raw HTML sink(s) in rendering code: ${hits.join("; ")}`);
    return `scanned ${typeFiles.length - 1} source files`;
  });

  console.log(`\nT0-SEC-OUTPUT: ${passed} passed, ${failed} failed out of ${passed + failed}`);
  console.log("========================================\n");
  process.exit(failed > 0 ? 1 : 0);
}

try {
  await setup();
} catch (e) {
  console.log(`FAIL setup - probe harness could not be prepared: ${e.message}`);
  console.log("T0-SEC-OUTPUT: ERROR");
  process.exit(2);
}

run().catch((e) => {
  console.error("probe error:", e);
  process.exit(2);
});
