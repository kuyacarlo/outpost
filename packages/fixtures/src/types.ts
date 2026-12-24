// Shared types for @outpost/fixtures — shapes mirror the future FastAPI
// responses and the MSW handlers in apps/console.

export type Role = "admin" | "owner" | "editor" | "viewer";

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  status: "active" | "disabled" | "locked";
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Session {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  ip: string;
  userAgent: string;
  current: boolean;
}

export type CellKind = "sql" | "python" | "markdown" | "r";
export type CellState = "done" | "running" | "stale" | "error" | "never-run";
export type ExecutionCount = number | "*" | null; // [3] / [*] / [ ]

export interface CellOutputTable {
  type: "table";
  columns: { name: string; type?: string; align?: "left" | "right" }[];
  rows: (string | number | null)[][];
  caption?: string;
}

export interface CellOutputBars {
  type: "bars";
  items: { label: string; value: number; display: string }[];
  caption?: string;
}

export interface CellOutputResult {
  type: "result";
  glyph: "✓" | "✕" | "!";
  text: string;
}

export interface CellOutputImage {
  type: "image";
  src: string;
  alt: string;
}

/** Raw HTML/JS output (interactive widget, embedded chart). Rendered only in a sandboxed iframe. */
export interface CellOutputHtml {
  type: "html";
  html: string;
  /** Frame title, e.g. "soil pH by barangay · widget". */
  title?: string;
}

export type CellOutput =
  | CellOutputTable
  | CellOutputBars
  | CellOutputResult
  | CellOutputImage
  | CellOutputHtml;

export interface NotebookCell {
  id: string;
  kind: CellKind;
  /** Mono label line, e.g. "sql · block clean_survey" */
  label: string;
  /** Optional right-side state on the label line, e.g. "ran 02:00" */
  labelRight?: string;
  source: string;
  executionCount: ExecutionCount;
  state: CellState;
  /** Markdown cell heading/body */
  heading?: string;
  body?: string;
  outputs: CellOutput[];
}

export interface Notebook {
  id: string;
  path: string;
  title: string;
  language: string;
  kernel: { status: "idle" | "busy" | "stopped"; name: string };
  snapshot?: number;
  dirty: boolean;
  neverRun: boolean;
  editedAt: string;
  cells: NotebookCell[];
}

export interface Pipeline {
  id: string;
  name: string;
  path: string;
  description: string;
  schedule: string | null;
  lastRun: {
    status: "passed" | "failed" | "running" | "queued";
    startedAt: string;
    durationMs?: number;
    snapshot?: number;
  } | null;
  cells: NotebookCell[];
  lineage: LineageGraph;
  tests: TestAnnotation[];
}

export interface TestAnnotation {
  name: string;
  status: "passed" | "failed" | "skipped";
  detail?: string;
}

export interface LineageNode {
  id: string;
  namespace: string;
  name: string;
  kind: "source" | "table" | "block" | "output";
  status: "pending" | "running" | "done" | "stale" | "failed";
  rows?: number;
}

export interface LineageEdge {
  from: string;
  to: string;
}

export interface LineageGraph {
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export interface RunEntry {
  id: string;
  pipeline: string;
  trigger: "schedule" | "manual" | "file drop" | "dependency";
  startedAt: string;
  durationMs: number;
  status: "passed" | "failed" | "running" | "cancelled";
  snapshot?: number;
}

export interface AttentionItem {
  id: string;
  severity: "error" | "warning" | "info";
  title: string;
  detail: string;
  href: string;
  at: string;
}

export interface FreshnessRow {
  table: string;
  status: "fresh" | "stale" | "blocked";
  detail: string;
}

export interface TableColumn {
  name: string;
  type: string;
  tests: { name: string; status: "passed" | "failed" | "none" }[];
  from: string;
}

export interface TableSnapshot {
  id: number;
  committedAt: string;
  rows: number;
  current: boolean;
}

export interface CatalogNode {
  name: string;
  kind: "namespace" | "table";
  children?: CatalogNode[];
}

export interface TableDetail {
  fqName: string;
  namespace: string;
  name: string;
  format: string;
  rowCount: number;
  currentSnapshot: number;
  tags: string[];
  schema: TableColumn[];
  preview: { columns: string[]; rows: (string | number | null)[][] };
  snapshots: TableSnapshot[];
  lineage: LineageGraph;
}

export interface SyncTarget {
  id: string;
  kind: "hub" | "bucket" | "usb";
  name: string;
  status: "connected" | "waiting" | "offline" | "not-configured" | "error";
  detail: string;
}

export interface SyncQueueItem {
  bundle: string;
  tables: string;
  sizeMb: number;
  createdAt: string;
  destination: string;
  status: "queued" | "writing" | "done" | "failed";
}

export interface SyncHistoryItem {
  bundle: string;
  route: string;
  sentAt: string;
  result: "verified" | "failed" | "pending";
}

export interface NeverSyncedItem {
  table: string;
  reason: string;
  tag: string;
}

export interface ModuleInfo {
  id: string;
  name: string;
  description: string;
  ramEstimate: string;
  enabled: boolean;
  alwaysOn?: boolean;
}

export interface SystemInfo {
  version: string;
  storage: { free: string; total: string; lakehouse: string };
  kernels: string;
  ups: { detected: boolean; type: string; interface: string };
  shutdownBelow: string;
  deferRunsBelow: string;
  lastIntegrityCheck: string;
}

export interface BackupInfo {
  target: string;
  schedule: string;
  lastBackup: string;
  lastRestoreTest: string;
}

export interface ApiToken {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revoked: boolean;
  /** Present only on creation — shown once. */
  secret?: string;
}

export interface ErrorLogEntry {
  at: string;
  source: string;
  level: "error" | "warning" | "info";
  message: string;
}

export interface SitePersona {
  id: "analyst" | "engineer" | "scientist";
  label: string;
  notebook: Notebook;
  sidePanel: Record<string, unknown>;
}

export interface CommonInfo {
  nodeName: string;
  version: string;
  kernelStatus: string;
  productName: string;
}
