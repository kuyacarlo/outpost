import type { AttentionItem, FreshnessRow, RunEntry } from "./types.js";

// 24-hour run timeline: ~12 entries across the three pipelines, mixed states.
export const runTimeline: RunEntry[] = [
  { id: "r-101", pipeline: "highland_crop_survey", trigger: "schedule", startedAt: "2026-11-27T18:00:00+08:00", durationMs: 1800, status: "passed", snapshot: 41 },
  { id: "r-102", pipeline: "weather_ingest", trigger: "file drop", startedAt: "2026-11-27T17:42:00+08:00", durationMs: 600, status: "passed" },
  { id: "r-103", pipeline: "soil_samples", trigger: "schedule", startedAt: "2026-11-27T10:03:00+08:00", durationMs: 2400, status: "failed" },
  { id: "r-104", pipeline: "nightly_weather_join", trigger: "schedule", startedAt: "2026-11-27T02:00:00+08:00", durationMs: 3200, status: "passed", snapshot: 12 },
  { id: "r-105", pipeline: "highland_crop_survey", trigger: "manual", startedAt: "2026-11-26T21:14:00+08:00", durationMs: 1900, status: "passed", snapshot: 40 },
  { id: "r-106", pipeline: "quarterly_export", trigger: "schedule", startedAt: "2026-11-26T18:00:00+08:00", durationMs: 8400, status: "passed" },
  { id: "r-107", pipeline: "weather_ingest", trigger: "file drop", startedAt: "2026-11-26T17:40:00+08:00", durationMs: 550, status: "passed" },
  { id: "r-108", pipeline: "soil_samples", trigger: "schedule", startedAt: "2026-11-26T10:03:00+08:00", durationMs: 2100, status: "passed" },
  { id: "r-109", pipeline: "highland_crop_survey", trigger: "schedule", startedAt: "2026-11-25T18:00:00+08:00", durationMs: 1750, status: "passed", snapshot: 39 },
  { id: "r-110", pipeline: "nightly_weather_join", trigger: "schedule", startedAt: "2026-11-25T02:00:00+08:00", durationMs: 3100, status: "failed" },
  { id: "r-111", pipeline: "quarterly_export", trigger: "manual", startedAt: "2026-11-24T19:22:00+08:00", durationMs: 9100, status: "passed" },
  { id: "r-112", pipeline: "highland_crop_survey", trigger: "schedule", startedAt: "2026-11-27T18:04:00+08:00", durationMs: 0, status: "running" },
];

export const needsAttention: AttentionItem[] = [
  {
    id: "att-1",
    severity: "error",
    title: "soil_samples failed",
    detail: "Test not_null(plot_id) failed on 3 rows at 10:03.",
    href: "/pipelines/soil_samples",
    at: "2026-11-27T10:03:00+08:00",
  },
  {
    id: "att-2",
    severity: "warning",
    title: "analytics.yield_model is stale",
    detail: "Its upstream join_weather committed snapshot 41 after the last run.",
    href: "/tables/analytics.yield_model",
    at: "2026-11-27T18:00:00+08:00",
  },
  {
    id: "att-3",
    severity: "warning",
    title: "Sync queue waiting for link",
    detail: "2 bundles (21 MB) queued for main-campus. Last contact 6 days ago.",
    href: "/sync",
    at: "2026-11-27T18:04:00+08:00",
  },
];

export const recentRuns: RunEntry[] = runTimeline.slice(0, 8);

export const tableFreshness: FreshnessRow[] = [
  { table: "clean.crop_survey", status: "fresh", detail: "fresh · 2h" },
  { table: "clean.weather_daily", status: "fresh", detail: "fresh · 2h" },
  { table: "analytics.yield_model", status: "stale", detail: "stale · upstream changed" },
  { table: "raw.soil_samples", status: "blocked", detail: "blocked · failing test" },
];
