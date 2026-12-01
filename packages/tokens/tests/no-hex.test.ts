import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../.."); // packages/tokens/tests -> repo root
const GUARD_DIRS = ["apps", "packages/ui/src"];
const SCAN_EXT = new Set([".ts", ".tsx", ".css", ".astro"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".astro", ".git"]);
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

function* walk(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      yield* walk(p);
    } else if (SCAN_EXT.has(p.slice(p.lastIndexOf(".")))) {
      yield p;
    }
  }
}

describe("no hand-written hex in app code", () => {
  it("apps/ and packages/ui/src contain no hex literals", () => {
    // Create placeholder dirs so the test is stable before those packages exist.
    const hits: string[] = [];
    for (const rel of GUARD_DIRS) {
      const abs = resolve(repoRoot, rel);
      if (!existsSync(abs)) continue;
      for (const file of walk(abs)) {
        const text = readFileSync(file, "utf8");
        const lines = text.split("\n");
        lines.forEach((line, i) => {
          // Allow hex inside comments? No — keep it strict; comments should not carry palette values.
          const m = line.match(HEX_RE);
          if (m) hits.push(`${file}:${i + 1} ${m.join(", ")}`);
        });
      }
    }
    expect(
      hits,
      `Hand-written hex found. Use var(--token) from @outpost/tokens instead.\n${hits.join("\n")}`,
    ).toEqual([]);
  });
});
