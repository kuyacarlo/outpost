import type { Pipeline } from "./types.js";

// Mirrors design/canvas/Console.dc.html — highland_crop_survey is the hero
// pipeline; the other two cover the schedule/file-drop/export shapes.

const cleanSurveySql = `-- block clean_survey · @test not_null(plot_id) · @test yield_kg >= 0
select plot_id, lower(crop) as crop,
       try_cast(yield_kg as double) as yield_kg, survey_week
from ref('crop_survey_forms')
where consent = 'yes'`;

const joinWeatherSql = `select s.plot_id, s.crop, s.yield_kg,
       avg(w.rain_mm) as rain_mm, avg(w.temp_c) as temp_c
from ref('clean_survey') s
join ref('weather_logger') w on w.day between s.survey_week and s.survey_week + 6
group by all`;

const yieldModelPy = `import polars as pl
import outpost.stats as stats

df = outpost.table("clean.join_weather", snapshot=41)
model = stats.ols("yield_kg ~ rain_mm + crop", df.to_pandas()).fit()
outpost.save("yield_model", model.summary2().tables[1])`;

export const highlandCropSurvey: Pipeline = {
  id: "highland_crop_survey",
  name: "highland_crop_survey",
  path: "pipelines/highland_crop_survey.py",
  description:
    "Survey forms from the tablets, joined to the weather logger, then modelled. Runs nightly at 02:00 and whenever a new form bundle arrives.",
  schedule: "0 2 * * *",
  lastRun: {
    status: "passed",
    startedAt: "2026-11-27T18:00:00+08:00",
    durationMs: 1800,
    snapshot: 41,
  },
  tests: [
    { name: "not_null(plot_id)", status: "passed" },
    { name: "yield_kg >= 0", status: "passed" },
    { name: "unique(plot_id)", status: "passed" },
  ],
  lineage: {
    nodes: [
      { id: "src-forms", namespace: "raw", name: "crop_survey_forms", kind: "source", status: "done", rows: 1284 },
      { id: "src-weather", namespace: "raw", name: "weather_logger", kind: "source", status: "done", rows: 8640 },
      { id: "blk-clean", namespace: "clean", name: "crop_survey", kind: "block", status: "done", rows: 1251 },
      { id: "blk-join", namespace: "clean", name: "join_weather", kind: "block", status: "stale", rows: 1251 },
      { id: "blk-model", namespace: "analytics", name: "yield_model", kind: "output", status: "stale" },
    ],
    edges: [
      { from: "src-forms", to: "blk-clean" },
      { from: "blk-clean", to: "blk-join" },
      { from: "src-weather", to: "blk-join" },
      { from: "blk-join", to: "blk-model" },
    ],
  },
  cells: [
    {
      id: "hc-md-1",
      kind: "markdown",
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done",
      heading: "Highland crop survey",
      body: "Survey forms from the tablets, joined to the weather logger, then modelled. Runs nightly at 02:00 and whenever a new form bundle arrives.",
      outputs: [],
    },
    {
      id: "hc-sql-1",
      kind: "sql",
      label: "sql · block",
      labelRight: "ran 02:00",
      source: cleanSurveySql,
      executionCount: 1,
      state: "done",
      outputs: [
        {
          type: "result",
          glyph: "✓",
          text: "2 tests passed · 1,251 rows · 0.3s",
        },
      ],
    },
    {
      id: "hc-md-2",
      kind: "markdown",
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done",
      heading: "Add weekly rain",
      body: "Each plot gets the mean rainfall for the week after its survey date.",
      outputs: [],
    },
    {
      id: "hc-sql-2",
      kind: "sql",
      label: "sql · block",
      labelRight: "edited · not run",
      source: joinWeatherSql,
      executionCount: 2,
      state: "stale",
      outputs: [
        {
          type: "result",
          glyph: "!",
          text: "stale · join_weather changed after the last run",
        },
      ],
    },
    {
      id: "hc-md-3",
      kind: "markdown",
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done",
      heading: "Model yield",
      body: "Ordinary least squares on yield against rain and crop.",
      outputs: [],
    },
    {
      id: "hc-py-1",
      kind: "python",
      label: "python",
      labelRight: "ran 02:00",
      source: yieldModelPy,
      executionCount: 3,
      state: "stale",
      outputs: [
        {
          type: "result",
          glyph: "!",
          text: "stale · join_weather changed after the last run",
        },
      ],
    },
  ],
};

export const nightlyWeatherJoin: Pipeline = {
  id: "nightly_weather_join",
  name: "nightly_weather_join",
  path: "pipelines/nightly_weather_join.sql",
  description:
    "Daily rollup of the field weather logger into clean.weather_daily. Runs at 02:00 before the survey pipeline.",
  schedule: "0 2 * * *",
  lastRun: {
    status: "passed",
    startedAt: "2026-11-27T02:00:00+08:00",
    durationMs: 3200,
    snapshot: 12,
  },
  tests: [
    { name: "not_null(day)", status: "passed" },
    { name: "rain_mm >= 0", status: "passed" },
  ],
  lineage: {
    nodes: [
      { id: "src-logger", namespace: "raw", name: "weather_logger", kind: "source", status: "done", rows: 8640 },
      { id: "tbl-daily", namespace: "clean", name: "weather_daily", kind: "table", status: "done", rows: 412 },
    ],
    edges: [{ from: "src-logger", to: "tbl-daily" }],
  },
  cells: [
    {
      id: "nw-sql-1",
      kind: "sql",
      label: "sql · block",
      labelRight: "ran 02:00",
      source: `-- block weather_daily · @test not_null(day) · @test rain_mm >= 0
select day,
       avg(temp_c) as temp_c,
       sum(rain_mm) as rain_mm,
       max(wind_kph) as wind_kph
from ref('weather_logger')
group by day`,
      executionCount: 1,
      state: "done",
      outputs: [
        {
          type: "result",
          glyph: "✓",
          text: "2 tests passed · 412 rows · 0.9s",
        },
      ],
    },
  ],
};

export const quarterlyExport: Pipeline = {
  id: "quarterly_export",
  name: "quarterly_export",
  path: "pipelines/quarterly_export.py",
  description:
    "Writes the quarter's de-identified tables to exports/ as Parquet for the hub. Runs Mondays at 18:00.",
  schedule: "0 18 * * 1",
  lastRun: {
    status: "passed",
    startedAt: "2026-11-26T18:00:00+08:00",
    durationMs: 8400,
  },
  tests: [],
  lineage: {
    nodes: [
      { id: "tbl-survey", namespace: "clean", name: "crop_survey", kind: "table", status: "done", rows: 1251 },
      { id: "tbl-join", namespace: "clean", name: "join_weather", kind: "table", status: "done", rows: 1251 },
      { id: "out-parquet", namespace: "out", name: "quarterly_yield", kind: "output", status: "done" },
    ],
    edges: [
      { from: "tbl-survey", to: "out-parquet" },
      { from: "tbl-join", to: "out-parquet" },
    ],
  },
  cells: [
    {
      id: "qe-py-1",
      kind: "python",
      label: "python · export",
      labelRight: "ran Mon 18:00",
      source: `import outpost

survey = outpost.table("clean.crop_survey", snapshot=41)
joined = outpost.table("clean.join_weather", snapshot=41)
out = survey.join(joined, on="plot_id", how="left")
outpost.export_parquet(out, "exports/quarterly_yield-2026-Q4.parquet")`,
      executionCount: 1,
      state: "done",
      outputs: [
        {
          type: "result",
          glyph: "✓",
          text: "exports/quarterly_yield-2026-Q4.parquet · 38 MB",
        },
      ],
    },
  ],
};

export const pipelines: Pipeline[] = [
  highlandCropSurvey,
  nightlyWeatherJoin,
  quarterlyExport,
];
