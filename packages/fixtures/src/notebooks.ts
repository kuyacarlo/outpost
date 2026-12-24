import type { Notebook, NotebookCell } from "./types.js";

// Mirrors design/canvas/Notebooks.dc.html — "Yield vs rainfall" is the open
// notebook (edited, unsaved changes); the rest cover the list states.

const yieldVsRainfallCells: NotebookCell[] = [
  {
    id: "nb-md-1",
    kind: "markdown" as const,
    label: "markdown",
    source: "",
    executionCount: null,
    state: "done" as const,
    heading: "Does weekly rainfall explain yield?",
    body: "Mean yield by crop first, then a regression on rain controlling for crop. Pinned to snapshot 41 so the numbers do not move under us.",
    outputs: [],
  },
  {
    id: "nb-py-1",
    kind: "python" as const,
    label: "python",
    source: `df = outpost.table("clean.join_weather", snapshot=41)
df.group_by("crop").agg(pl.col("yield_kg").mean())`,
    executionCount: 3,
    state: "done" as const,
    outputs: [
      {
        type: "bars" as const,
        caption: "mean yield_kg by crop · sample data",
        items: [
          { label: "potato", value: 530.2, display: "530.2" },
          { label: "cabbage", value: 404.8, display: "404.8" },
          { label: "carrot", value: 288.5, display: "288.5" },
        ],
      },
    ],
  },
  {
    id: "nb-py-2",
    kind: "python" as const,
    label: "python",
    source: `import statsmodels.formula.api as smf

m = smf.ols("yield_kg ~ rain_mm + C(crop)", df.to_pandas()).fit()
m.params`,
    executionCount: 4,
    state: "done" as const,
    outputs: [
      {
        type: "table" as const,
        columns: [
          { name: "term", align: "left" },
          { name: "coef", align: "right" },
          { name: "p", align: "right" },
        ],
        rows: [
          ["Intercept", 212.4, 0.001],
          ["rain_mm", 18.7, 0.004],
          ["crop[potato]", 104.9, 0.012],
          ["crop[cabbage]", 61.3, 0.031],
        ],
      },
    ],
  },
];

export const yieldVsRainfall: Notebook = {
  id: "yield_vs_rainfall",
  path: "notebooks/yield_vs_rainfall.py",
  title: "Yield vs rainfall",
  language: "python 3.12",
  kernel: { status: "busy", name: "py-3.12-local" },
  snapshot: 41,
  dirty: true, // unsaved edits — the "edited 2h ago" state
  neverRun: false,
  editedAt: "2026-11-27T16:20:00+08:00",
  cells: yieldVsRainfallCells,
};

export const surveyQaChecks: Notebook = {
  id: "survey_qa_checks",
  path: "notebooks/survey_qa_checks.sql",
  title: "Survey QA checks",
  language: "sql",
  kernel: { status: "idle", name: "sql-duckdb" },
  dirty: false,
  neverRun: false,
  editedAt: "2026-11-26T11:05:00+08:00",
  cells: [
    {
      id: "qa-md-1",
      kind: "markdown",
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done",
      heading: "Survey QA checks",
      body: "Constraint checks run against raw.crop_survey_forms before clean_survey commits.",
      outputs: [],
    },
    {
      id: "qa-sql-1",
      kind: "sql",
      label: "sql · check",
      source: `select plot_id, yield_kg, submitted_at
from ref('crop_survey_forms')
where consent = 'yes'
  and (plot_id is null or yield_kg < 0)`,
      executionCount: 2,
      state: "done",
      outputs: [
        {
          type: "result",
          glyph: "✓",
          text: "not_null(plot_id) · yield_kg >= 0 · 1,251 rows",
        },
      ],
    },
  ],
};

export const soilPhByBarangay: Notebook = {
  id: "soil_ph_by_barangay",
  path: "notebooks/soil_ph_by_barangay.py",
  title: "Soil pH by barangay",
  language: "python 3.12",
  kernel: { status: "stopped", name: "py-3.12-local" },
  dirty: false,
  neverRun: false,
  editedAt: "2026-11-14T15:40:00+08:00",
  cells: [
    {
      id: "ph-py-1",
      kind: "python",
      label: "python",
      source: `df = outpost.table("raw.soil_samples")
df.group_by("barangay").agg(pl.col("ph").mean(), pl.len())`,
      executionCount: 1,
      state: "done",
      outputs: [
        {
          type: "table",
          columns: [
            { name: "barangay", align: "left" },
            { name: "ph", align: "right" },
            { name: "n", align: "right" },
          ],
          rows: [
            ["[BARANGAY A]", 6.1, 42],
            ["[BARANGAY B]", 5.8, 38],
            ["[BARANGAY C]", 6.4, 51],
          ],
        },
        {
          type: "html",
          title: "soil pH by barangay · widget",
          html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 0.75rem; font: 1rem/1.4 system-ui, sans-serif; background: #141310; color: #e8e5df; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
  li { display: grid; grid-template-columns: 9rem 1fr 3rem; gap: 0.5rem; align-items: center; }
  span.bar { height: 0.75rem; background: #c8a86b; border-radius: 0.1875rem; }
</style>
</head>
<body>
<ol id="bars"></ol>
<script>
  const rows = [["[BARANGAY A]", 6.1, 42], ["[BARANGAY B]", 5.8, 38], ["[BARANGAY C]", 6.4, 51]];
  const list = document.getElementById("bars");
  for (const [label, ph, n] of rows) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = label;
    const track = document.createElement("span");
    const bar = document.createElement("span");
    bar.className = "bar";
    bar.style.width = ((ph - 5) / 2) * 100 + "%";
    track.appendChild(bar);
    const value = document.createElement("span");
    value.textContent = ph.toFixed(1) + " · n " + n;
    item.append(name, track, value);
    list.appendChild(item);
  }
</script>
</body>
</html>`,
        },
      ],
    },
  ],
};

// Never run: cells exist, no execution counts, kernel stopped.
export const weatherLoggerDrift: Notebook = {
  id: "weather_logger_drift",
  path: "notebooks/weather_logger_drift.py",
  title: "Weather logger drift",
  language: "python 3.12",
  kernel: { status: "stopped", name: "py-3.12-local" },
  dirty: false,
  neverRun: true,
  editedAt: "2026-11-10T09:12:00+08:00",
  cells: [
    {
      id: "drift-md-1",
      kind: "markdown",
      label: "markdown",
      source: "",
      executionCount: null,
      state: "done",
      heading: "Weather logger drift",
      body: "Compare logger readings against the reference station to spot sensor drift before it biases the join.",
      outputs: [],
    },
    {
      id: "drift-py-1",
      kind: "python",
      label: "python",
      source: `logger = outpost.table("raw.weather_logger")
ref = outpost.table("ref.weather_stations")
diff = logger.join(ref, on="station_id")
diff.select("day", "temp_delta_c").describe()`,
      executionCount: null,
      state: "never-run",
      outputs: [],
    },
  ],
};

export const notebooks: Notebook[] = [
  yieldVsRainfall,
  surveyQaChecks,
  soilPhByBarangay,
  weatherLoggerDrift,
];
