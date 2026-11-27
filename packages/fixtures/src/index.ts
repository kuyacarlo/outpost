// @outpost/fixtures — MSW-shaped JSON fixtures for the console + site.
// Every surface the future FastAPI backend will serve has a typed fixture
// here. Sample data mirrors design/canvas/*.dc.html; [BRACKET] placeholders
// stay visible where the design has them.

export * from "./types.js";
export * as common from "./common.js";
export * as auth from "./auth.js";
export * as overview from "./overview.js";
export * as pipelines from "./pipelines.js";
export * as notebooks from "./notebooks.js";
export * as tables from "./tables.js";
export * as sync from "./sync.js";
export * as settings from "./settings.js";
export * as site from "./site.js";
