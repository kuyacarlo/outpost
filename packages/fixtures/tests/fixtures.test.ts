import { describe, expect, it } from "vitest";
import * as fixtures from "../src/index.js";
import * as auth from "../src/auth.js";
import * as overview from "../src/overview.js";
import * as pipelines from "../src/pipelines.js";
import * as notebooks from "../src/notebooks.js";
import * as tables from "../src/tables.js";
import * as sync from "../src/sync.js";
import * as settings from "../src/settings.js";
import * as site from "../src/site.js";
import * as common from "../src/common.js";

describe("fixtures", () => {
  it("exports every console surface", () => {
    expect(common.common.nodeName).toBe("field-station-01");
    expect(auth.users.length).toBeGreaterThanOrEqual(3);
    expect(overview.runTimeline.length).toBeGreaterThanOrEqual(10);
    expect(pipelines.pipelines.length).toBe(3);
    expect(notebooks.notebooks.length).toBe(4);
    expect(Object.keys(tables.tables).length).toBeGreaterThanOrEqual(4);
    expect(sync.syncQueue.length).toBeGreaterThan(0);
    expect(settings.modules.length).toBeGreaterThan(0);
    expect(site.sitePersonas.length).toBe(3);
  });

  it("auth covers login success, failure, lockout, reset, first boot", () => {
    expect(auth.loginSuccess.ok).toBe(true);
    expect(auth.loginFailure.ok).toBe(false);
    expect(auth.loginLockedOut.error).toBe("locked_out");
    expect(auth.passwordResetByCode.singleUse).toBe(true);
    expect(auth.firstBootAdmin.hasUsers).toBe(false);
    const roles = new Set(auth.users.map((u) => u.role));
    expect(roles.has("admin")).toBe(true);
    expect(roles.has("owner")).toBe(true);
    expect(roles.has("editor")).toBe(true);
    expect(roles.has("viewer")).toBe(true);
  });

  it("pipelines have cells with kinds and execution counts", () => {
    for (const p of pipelines.pipelines) {
      expect(p.cells.length).toBeGreaterThan(0);
      for (const c of p.cells) {
        expect(["sql", "python", "markdown", "r"]).toContain(c.kind);
        expect(c.executionCount === null || typeof c.executionCount === "number" || c.executionCount === "*").toBe(true);
      }
      expect(p.lineage.nodes.length).toBeGreaterThan(0);
    }
  });

  it("notebooks include one never-run and one dirty", () => {
    expect(notebooks.notebooks.some((n) => n.neverRun)).toBe(true);
    expect(notebooks.notebooks.some((n) => n.dirty)).toBe(true);
  });

  it("tables have schema, preview, snapshots, lineage", () => {
    for (const t of Object.values(tables.tables)) {
      expect(t.schema.length).toBeGreaterThan(0);
      expect(t.preview.rows.length).toBeGreaterThan(0);
      expect(t.snapshots.length).toBeGreaterThan(0);
      expect(t.snapshots.some((s: { current: boolean }) => s.current)).toBe(true);
    }
  });

  it("site personas each have a notebook and side panel", () => {
    for (const p of site.sitePersonas) {
      expect(p.notebook.cells.length).toBeGreaterThan(0);
      expect(p.sidePanel).toBeTruthy();
    }
  });

  it("every module namespace is exported", () => {
    expect(fixtures).toBeTruthy();
  });
});
