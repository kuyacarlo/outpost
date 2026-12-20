#!/usr/bin/env node
// Export packages/fixtures to JSON embedded by the Go console API.

import { registerHooks } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL &&
      context.parentURL.startsWith("file://") &&
      context.parentURL.includes("/packages/fixtures/src/") &&
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      specifier.endsWith(".js")
    ) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const fx = await import(pathToFileURL(join(root, "packages/fixtures/src/index.ts")).href);
const keys = ["auth", "common", "overview", "pipelines", "notebooks", "tables", "sync", "settings"];
const out = {};
for (const key of keys) out[key] = fx[key];
const json = JSON.stringify(out, null, 2) + "\n";
const dest = join(root, "backend/internal/consoleapi/fixtures.json");
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, json);
console.log(`wrote ${dest} (${readFileSync(dest).length} bytes)`);
