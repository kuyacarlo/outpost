import type { SitePersona } from "./types.js";

// Landing-page hero demos (Main.dc.html): one notebook + side panel per role.
// Data matches the console fixtures where they overlap.

const analystNotebook = {
  id: "site-analyst-harvest",
  path: "analysis/harvest_by_barangay.py",
  title: "Harvest 2026",
  language: "sql",
  kernel: { status: "idle" as const, name: "sql-duckdb" },
  snapshot: 41,
  dirty: false,
  neverRun: false,
  editedAt: "2026-11-27T15:00:00+08:00",
  cells: [
    {
      id: "sa-md-1",
      kind: "markdown" as const,
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done" as const,
      heading: "Harvest 2026",
      body: "Average yield by barangay for the current season.",
      outputs: [],
    },
    {
      id: "sa-sql-1",
      kind: "sql" as const,
      label: "sql",
      source: `select barangay, avg(yield_kg) as avg_yield
from analytics.harvest_2026
group by 1 order by 2 desc`,
      executionCount: 1,
      state: "done" as const,
      outputs: [
        {
          type: "table" as const,
          columns: [
            { name: "barangay", align: "left" as const },
            { name: "avg_yield", align: "right" as const },
          ],
          rows: [
            ["[BARANGAY A]", 512.4],
            ["[BARANGAY B]", 414.9],
            ["[BARANGAY C]", 338.2],
          ],
        },
      ],
    },
    {
      id: "sa-sql-2",
      kind: "sql" as const,
      label: "sql",
      source: `select * from ref('crop_survey_forms') where consent = 'yes'`,
      executionCount: 2,
      state: "done" as const,
      outputs: [
        { type: "result" as const, glyph: "✓" as const, text: "not_null(plot_id) · yield_kg >= 0 · 1,251 rows" },
      ],
    },
  ],
};

const engineerNotebook = {
  id: "site-engineer-join",
  path: "pipelines/highland_crop_survey.py",
  title: "Highland crop survey",
  language: "python 3.12",
  kernel: { status: "idle" as const, name: "py-3.12-local" },
  snapshot: 41,
  dirty: false,
  neverRun: false,
  editedAt: "2026-11-27T18:00:00+08:00",
  cells: [
    {
      id: "se-md-1",
      kind: "markdown" as const,
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done" as const,
      heading: "Add weekly rain",
      body: "Each plot gets the mean rainfall for the week after its survey date.",
      outputs: [],
    },
    {
      id: "se-sql-1",
      kind: "sql" as const,
      label: "sql · block",
      source: `select s.plot_id, s.crop, s.yield_kg,
       avg(w.rain_mm) as rain_mm, avg(w.temp_c) as temp_c
from ref('clean_survey') s
join ref('weather_logger') w on w.day between s.survey_week and s.survey_week + 6
group by all`,
      executionCount: 2,
      state: "done" as const,
      outputs: [
        {
          type: "table" as const,
          caption: "preview · 4 of 1,251 rows · sample data",
          columns: [
            { name: "plot_id", align: "left" as const },
            { name: "crop", align: "left" as const },
            { name: "yield_kg", align: "right" as const },
            { name: "rain_mm", align: "right" as const },
            { name: "temp_c", align: "right" as const },
          ],
          rows: [
            ["P-0117", "cabbage", 412.0, 6.8, 26.4],
            ["P-0118", "carrot", 288.5, 9.1, 27.0],
            ["P-0119", "potato", 530.2, 4.2, 24.8],
            ["P-0120", "cabbage", 401.7, 7.5, 25.9],
          ],
        },
      ],
    },
    {
      id: "se-py-1",
      kind: "python" as const,
      label: "python",
      source: `import outpost

survey = outpost.table("clean.crop_survey", snapshot=41)
joined = outpost.table("clean.join_weather", snapshot=41)
outpost.save("yield_model", joined)`,
      executionCount: 3,
      state: "done" as const,
      outputs: [{ type: "result" as const, glyph: "✓" as const, text: "yield_model saved · snapshot 41" }],
    },
  ],
};

const scientistNotebook = {
  id: "site-scientist-model",
  path: "experiments/yield_model.py",
  title: "Yield model",
  language: "python 3.12",
  kernel: { status: "idle" as const, name: "py-3.12-local" },
  snapshot: 41,
  dirty: false,
  neverRun: false,
  editedAt: "2026-11-27T17:30:00+08:00",
  cells: [
    {
      id: "ss-md-1",
      kind: "markdown" as const,
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done" as const,
      heading: "Yield model experiments",
      body: "Log every run so the numbers can be reproduced later.",
      outputs: [],
    },
    {
      id: "ss-py-1",
      kind: "python" as const,
      label: "python",
      source: `import outpost

exp = outpost.experiment("yield_model")
df = outpost.table("clean.join_weather", snapshot=41)
m = exp.log_run(params={"features": ["rain_mm", "crop"]}, metrics={"r2": 0.61})`,
      executionCount: 7,
      state: "done" as const,
      outputs: [{ type: "result" as const, glyph: "✓" as const, text: "run 7 logged · r2 0.61" }],
    },
  ],
};

export const sitePersonas: SitePersona[] = [
  {
    id: "analyst",
    label: "Data analyst",
    notebook: analystNotebook,
    sidePanel: {
      kind: "table-schema-export",
      table: "analytics.harvest_2026",
      schema: [
        { name: "barangay", type: "VARCHAR" },
        { name: "avg_yield", type: "DOUBLE" },
        { name: "plots", type: "INTEGER" },
      ],
      exportStatus: { format: "parquet", state: "ready", path: "exports/harvest_2026.parquet" },
    },
  },
  {
    id: "engineer",
    label: "Data engineer",
    notebook: engineerNotebook,
    sidePanel: {
      kind: "lineage",
      nodes: [
        { id: "src-forms", name: "crop_survey_forms", status: "done" },
        { id: "blk-clean", name: "crop_survey", status: "done" },
        { id: "blk-join", name: "join_weather", status: "done" },
        { id: "blk-model", name: "yield_model", status: "done" },
      ],
      edges: [
        { from: "src-forms", to: "blk-clean" },
        { from: "blk-clean", to: "blk-join" },
        { from: "blk-join", to: "blk-model" },
      ],
      statusLine: "lineage green · all blocks passed",
    },
  },
  {
    id: "scientist",
    label: "Data scientist",
    notebook: scientistNotebook,
    sidePanel: {
      kind: "experiments",
      experiment: "yield_model",
      runs: [
        { id: 5, r2: 0.52, at: "2026-11-20" },
        { id: 6, r2: 0.58, at: "2026-11-24" },
        { id: 7, r2: 0.61, at: "2026-11-27" },
      ],
      latestRun: 7,
    },
  },
];
