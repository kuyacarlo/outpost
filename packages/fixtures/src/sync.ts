import type { NeverSyncedItem, SyncHistoryItem, SyncQueueItem, SyncTarget } from "./types.js";

// Mirrors Sync.dc.html: 3 targets (hub waiting, bucket unconfigured, USB
// connected), a 3-item queue, history, and the never-synced list.

export const syncTargets: SyncTarget[] = [
  {
    id: "hub-main-campus",
    kind: "hub",
    name: "main-campus",
    status: "waiting",
    detail: "last contact 6 days ago · resumable",
  },
  {
    id: "bucket-s3",
    kind: "bucket",
    name: "S3 bucket",
    status: "not-configured",
    detail: "add a key while online",
  },
  {
    id: "usb-field-ssd",
    kind: "usb",
    name: "USB · field-ssd",
    status: "connected",
    detail: "mounted at /media/field-ssd",
  },
];

export const syncQueue: SyncQueueItem[] = [
  {
    bundle: "b-0043",
    tables: "crop_survey · snap 41",
    sizeMb: 18,
    createdAt: "2026-11-27T18:00:00+08:00",
    destination: "main-campus",
    status: "queued",
  },
  {
    bundle: "b-0042",
    tables: "weather_logger · snap 12",
    sizeMb: 3,
    createdAt: "2026-11-27T17:42:00+08:00",
    destination: "main-campus",
    status: "queued",
  },
  {
    bundle: "b-0041",
    tables: "soil_samples · snap 4",
    sizeMb: 2,
    createdAt: "2026-11-26T10:03:00+08:00",
    destination: "main-campus",
    status: "failed",
  },
];

export const syncHistory: SyncHistoryItem[] = [
  { bundle: "b-0040", route: "usb → main-campus", sentAt: "2026-11-11", result: "verified" },
  { bundle: "b-0039", route: "link → main-campus", sentAt: "2026-11-09", result: "verified" },
  { bundle: "b-0038", route: "link → main-campus", sentAt: "2026-11-07", result: "verified" },
  { bundle: "b-0037", route: "usb → main-campus", sentAt: "2026-11-04", result: "failed" },
];

export const neverSynced: NeverSyncedItem[] = [
  {
    table: "raw.crop_survey_forms",
    reason: "PII · never sync",
    tag: "PII · never sync",
  },
  {
    table: "raw.community_maps",
    reason: "community-owned · never sync",
    tag: "community-owned · never sync",
  },
];
