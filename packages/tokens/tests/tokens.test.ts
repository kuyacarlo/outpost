import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import tokensJson from "../../../design/design-system/tokens.json" with { type: "json" };

const here = dirname(fileURLToPath(import.meta.url));
const cssPath = resolve(here, "../src/generated/tokens.css");
const css = readFileSync(cssPath, "utf8");

describe("tokens.css", () => {
  it("has a :root block (dark) and a [data-theme=\"light\"] block", () => {
    expect(css).toMatch(/:root\s*\{/);
    expect(css).toMatch(/\[data-theme="light"\]\s*\{/);
  });

  it("uses the dark theme values in :root", () => {
    const rootBlock = css.split("[data-theme")[0];
    expect(rootBlock).toContain("--bg: #141310");
    expect(rootBlock).toContain("--accent: #F08A3C");
  });

  it("uses the light theme values in the light block", () => {
    const lightBlock = css.split("[data-theme")[1] ?? "";
    expect(lightBlock).toContain("--bg: #FBFBFA");
    expect(lightBlock).toContain("--accent: #B45309");
  });

  it("contains no px units", () => {
    // Strip comments first; the header mentions "px" only in prose? It doesn't, but be safe.
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(noComments).not.toMatch(/\dpx\b/);
  });

  it("every color token in tokens.json has a -- custom property in both blocks", () => {
    for (const t of tokensJson.color.tokens) {
      const decl = `--${t.name}:`;
      const rootPart = css.split("[data-theme")[0];
      const lightPart = css.split("[data-theme")[1] ?? "";
      expect(rootPart, `missing ${decl} in :root`).toContain(decl);
      expect(lightPart, `missing ${decl} in light block`).toContain(decl);
    }
  });

  it("has no external requests (no @import, no url(), no http)", () => {
    expect(css).not.toMatch(/@import/);
    expect(css).not.toMatch(/url\(/);
    expect(css).not.toMatch(/https?:\/\//);
  });
});
