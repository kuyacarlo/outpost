import type { CatalogNode, TableDetail } from "./types.js";

// Catalog mirrors the Tables.dc.html sidebar: raw / clean / analytics.
export const catalogTree: CatalogNode[] = [
  {
    name: "raw",
    kind: "namespace",
    children: [
      { name: "crop_survey_forms", kind: "table" },
      { name: "weather_logger", kind: "table" },
      { name: "soil_samples", kind: "table" },
      { name: "community_maps", kind: "table" },
    ],
  },
  {
    name: "clean",
    kind: "namespace",
    children: [
      { name: "crop_survey", kind: "table" },
      { name: "join_weather", kind: "table" },
      { name: "weather_daily", kind: "table" },
    ],
  },
  {
    name: "analytics",
    kind: "namespace",
    children: [{ name: "yield_model", kind: "table" }],
  },
  {
    name: "ref",
    kind: "namespace",
    children: [{ name: "weather_stations", kind: "table" }],
  },
  {
    name: "out",
    kind: "namespace",
    children: [{ name: "quarterly_yield", kind: "table" }],
  },
];

const joinWeatherSchema = [
  { name: "plot_id", type: "VARCHAR", tests: [{ name: "not_null", status: "passed" as const }, { name: "unique", status: "passed" as const }], from: "clean_survey" },
  { name: "barangay", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "clean_survey" },
  { name: "crop", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "clean_survey" },
  { name: "yield_kg", type: "DOUBLE", tests: [{ name: "yield_kg >= 0", status: "passed" as const }], from: "clean_survey" },
  { name: "survey_week", type: "DATE", tests: [{ name: "not_null", status: "passed" as const }], from: "clean_survey" },
  { name: "rain_mm", type: "DOUBLE", tests: [{ name: "rain_mm >= 0", status: "passed" as const }], from: "weather_logger" },
  { name: "temp_c", type: "DOUBLE", tests: [{ name: "none", status: "none" as const }], from: "weather_logger" },
];

const joinWeatherPreview = {
  columns: ["plot_id", "barangay", "crop", "yield_kg", "rain_mm", "temp_c"],
  rows: [
    ["P-0117", "[BARANGAY A]", "cabbage", 412.0, 6.8, 26.4],
    ["P-0118", "[BARANGAY A]", "carrot", 288.5, 9.1, 27.0],
    ["P-0119", "[BARANGAY B]", "potato", 530.2, 4.2, 24.8],
    ["P-0120", "[BARANGAY B]", "cabbage", 401.7, 7.5, 25.9],
    ["P-0121", "[BARANGAY C]", "carrot", 265.9, 11.3, 26.1],
  ] as (string | number | null)[][],
};

const joinWeatherSnapshots = [
  { id: 41, committedAt: "2026-11-27T18:00:00+08:00", rows: 1251, current: true },
  { id: 40, committedAt: "2026-11-26T18:00:00+08:00", rows: 1109, current: false },
  { id: 39, committedAt: "2026-11-25T18:00:00+08:00", rows: 1032, current: false },
  { id: 38, committedAt: "2026-11-24T18:00:00+08:00", rows: 998, current: false },
];

export const joinWeatherTable: TableDetail = {
  fqName: "clean.join_weather",
  namespace: "clean",
  name: "join_weather",
  format: "open table format",
  rowCount: 1251,
  currentSnapshot: 41,
  tags: ["de-identified", "syncs to main-campus"],
  schema: joinWeatherSchema,
  preview: joinWeatherPreview,
  snapshots: joinWeatherSnapshots,
  lineage: {
    nodes: [
      { id: "n-raw-forms", namespace: "raw", name: "crop_survey_forms", kind: "source", status: "done", rows: 1284 },
      { id: "n-clean-survey", namespace: "clean", name: "crop_survey", kind: "table", status: "done", rows: 1251 },
      { id: "n-join", namespace: "clean", name: "join_weather", kind: "table", status: "done", rows: 1251 },
      { id: "n-model", namespace: "analytics", name: "yield_model", kind: "output", status: "stale" },
    ],
    edges: [
      { from: "n-raw-forms", to: "n-clean-survey" },
      { from: "n-clean-survey", to: "n-join" },
      { from: "n-join", to: "n-model" },
    ],
  },
};

export const rawSurveyResponses: TableDetail = {
  fqName: "raw.survey_responses",
  namespace: "raw",
  name: "survey_responses",
  format: "parquet drops",
  rowCount: 1310,
  currentSnapshot: 7,
  tags: ["PII · never sync"],
  schema: [
    { name: "response_id", type: "VARCHAR", tests: [{ name: "not_null", status: "passed" as const }, { name: "unique", status: "passed" as const }], from: "ingest" },
    { name: "plot_id", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "ingest" },
    { name: "respondent_name", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "ingest" },
    { name: "submitted_at", type: "TIMESTAMP", tests: [{ name: "not_null", status: "passed" as const }], from: "ingest" },
    { name: "consent", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "ingest" },
  ],
  preview: {
    columns: ["response_id", "plot_id", "submitted_at", "consent"],
    rows: [
      ["R-9001", "P-0117", "2026-11-20T09:12:00+08:00", "yes"],
      ["R-9002", "P-0118", "2026-11-20T09:40:00+08:00", "yes"],
      ["R-9003", "P-0119", "2026-11-21T10:05:00+08:00", "no"],
    ],
  },
  snapshots: [
    { id: 7, committedAt: "2026-11-27T17:42:00+08:00", rows: 1310, current: true },
    { id: 6, committedAt: "2026-11-26T17:40:00+08:00", rows: 1298, current: false },
  ],
  lineage: {
    nodes: [
      { id: "src-tablets", namespace: "raw", name: "survey_responses", kind: "source", status: "done", rows: 1310 },
      { id: "out-clean", namespace: "clean", name: "crop_survey", kind: "table", status: "done", rows: 1251 },
    ],
    edges: [{ from: "src-tablets", to: "out-clean" }],
  },
};

export const weatherStationsRef: TableDetail = {
  fqName: "ref.weather_stations",
  namespace: "ref",
  name: "weather_stations",
  format: "csv seed",
  rowCount: 14,
  currentSnapshot: 3,
  tags: ["reference data"],
  schema: [
    { name: "station_id", type: "VARCHAR", tests: [{ name: "not_null", status: "passed" as const }, { name: "unique", status: "passed" as const }], from: "seed" },
    { name: "name", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "seed" },
    { name: "lat", type: "DOUBLE", tests: [{ name: "none", status: "none" as const }], from: "seed" },
    { name: "lon", type: "DOUBLE", tests: [{ name: "none", status: "none" as const }], from: "seed" },
    { name: "elevation_m", type: "INTEGER", tests: [{ name: "none", status: "none" as const }], from: "seed" },
  ],
  preview: {
    columns: ["station_id", "name", "lat", "lon", "elevation_m"],
    rows: [
      ["WS-01", "[STATION NAME]", 16.4023, 120.5964, 412],
      ["WS-02", "[STATION NAME]", 16.3891, 120.6102, 388],
      ["WS-03", "[STATION NAME]", 16.3710, 120.5888, 455],
    ],
  },
  snapshots: [{ id: 3, committedAt: "2026-11-01T09:00:00+08:00", rows: 14, current: true }],
  lineage: {
    nodes: [{ id: "ref-stations", namespace: "ref", name: "weather_stations", kind: "table", status: "done", rows: 14 }],
    edges: [],
  },
};

export const quarterlyYieldOut: TableDetail = {
  fqName: "out.quarterly_yield",
  namespace: "out",
  name: "quarterly_yield",
  format: "parquet export",
  rowCount: 1251,
  currentSnapshot: 2,
  tags: ["export target"],
  schema: [
    { name: "plot_id", type: "VARCHAR", tests: [{ name: "not_null", status: "passed" as const }], from: "clean.join_weather" },
    { name: "crop", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "clean.join_weather" },
    { name: "yield_kg", type: "DOUBLE", tests: [{ name: "none", status: "none" as const }], from: "clean.join_weather" },
    { name: "rain_mm", type: "DOUBLE", tests: [{ name: "none", status: "none" as const }], from: "clean.join_weather" },
    { name: "quarter", type: "VARCHAR", tests: [{ name: "none", status: "none" as const }], from: "derived" },
  ],
  preview: {
    columns: ["plot_id", "crop", "yield_kg", "rain_mm", "quarter"],
    rows: [
      ["P-0117", "cabbage", 412.0, 6.8, "2026-Q4"],
      ["P-0118", "carrot", 288.5, 9.1, "2026-Q4"],
      ["P-0119", "potato", 530.2, 4.2, "2026-Q4"],
    ],
  },
  snapshots: [
    { id: 2, committedAt: "2026-11-26T18:00:00+08:00", rows: 1251, current: true },
    { id: 1, committedAt: "2026-09-30T18:00:00+08:00", rows: 1188, current: false },
  ],
  lineage: {
    nodes: [
      { id: "in-survey", namespace: "clean", name: "crop_survey", kind: "table", status: "done", rows: 1251 },
      { id: "in-join", namespace: "clean", name: "join_weather", kind: "table", status: "done", rows: 1251 },
      { id: "out-q", namespace: "out", name: "quarterly_yield", kind: "output", status: "done", rows: 1251 },
    ],
    edges: [
      { from: "in-survey", to: "out-q" },
      { from: "in-join", to: "out-q" },
    ],
  },
};

export const tables: Record<string, TableDetail> = {
  "clean.join_weather": joinWeatherTable,
  "raw.survey_responses": rawSurveyResponses,
  "ref.weather_stations": weatherStationsRef,
  "out.quarterly_yield": quarterlyYieldOut,
};
