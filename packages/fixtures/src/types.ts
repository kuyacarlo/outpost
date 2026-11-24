// API contract: response shapes of the future FastAPI backend (`/api/v1/...`).
// Fixtures in ../data/*.json follow these types; MSW serves them; screens consume them.
// Timestamps are ISO 8601 strings in the node's local time with offset. Sizes are bytes.

/* ---------- shared ---------- */

export type Iso = string;
export type Role = 'admin' | 'analyst' | 'viewer';
/** Execution count: a number once run, "*" while running, null when never run. */
export type ExecCount = number | '*' | null;

export interface ApiError {
  detail: string;
  /** Short id shown to the user and written to the local error log. */
  error_id: string;
}

/* ---------- node + session + auth ---------- */

export interface NodeInfo {
  name: string;
  version: string;
  /** True on a fresh node with no users: /login shows first-boot admin setup. */
  first_boot: boolean;
}

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  role: Role;
}

export type AuthState = 'signed_in' | 'signed_out' | 'first_boot' | 'locked';

export interface Session {
  state: AuthState;
  user: SessionUser | null;
}

export interface LoginRequest { username: string; password: string }
export interface ResetRequest { code: string; new_password: string }
export interface SetupRequest { username: string; password: string }

export interface LoginResult {
  ok: boolean;
  session: Session | null;
  /** Present when the account is locked: minutes until the next attempt is allowed. */
  locked_minutes?: number;
  message?: string;
}

export interface AuthFixtures {
  session: Session;
  signed_out: Session;
  first_boot: Session;
  locked: LoginResult;
  login_ok: LoginResult;
  reset_ok: LoginResult;
  setup_ok: LoginResult;
  lockout: { max_attempts: number; minutes: number };
  reset_code: { length: number; valid_hours: number; example: string };
}

/* ---------- notebooks + cells ---------- */

export type CellKind = 'sql' | 'python' | 'markdown';
/** idle: ran and unchanged. edited: source changed since the last run. stale: upstream changed. */
export type CellState = 'never_run' | 'queued' | 'running' | 'idle' | 'edited' | 'stale' | 'error';

export interface TableOutput {
  type: 'table';
  caption?: string;
  columns: string[];
  rows: (string | number | null)[][];
  /** Total rows in the result when `rows` is a preview. */
  total_rows?: number;
}

export interface BarsOutput {
  type: 'bars';
  caption?: string;
  bars: { label: string; value: number }[];
}

export interface ResultOutput {
  type: 'result';
  tone: 'success' | 'danger' | 'neutral';
  text: string;
}

/** Rich HTML/JS output. Rendered only in a sandboxed iframe (no same-origin). */
export interface HtmlOutput {
  type: 'html';
  title: string;
  html: string;
}

export type CellOutputData = TableOutput | BarsOutput | ResultOutput | HtmlOutput;

export interface Cell {
  id: string;
  kind: CellKind;
  source: string;
  /** Mono label line, e.g. "sql · block". */
  label: string;
  /** Block name for pipeline cells (`-- block clean_survey`), else null. */
  block: string | null;
  count: ExecCount;
  state: CellState;
  /** Right side of the label line, e.g. "ran 02:00" or "edited · not run". */
  state_label: string | null;
  outputs: CellOutputData[];
}

export type KernelStatus = 'idle' | 'busy' | 'starting' | 'dead';

export interface NotebookSummary {
  id: string;
  title: string;
  path: string;
  edited_at: Iso;
  edited_label: string;
}

export interface Notebook extends NotebookSummary {
  language: string;
  kernel: KernelStatus;
  snapshot: number | null;
  cells: Cell[];
}

export interface RunResult {
  ok: boolean;
  label: string;
  duration_s: number;
  cells: Pick<Cell, 'id' | 'count' | 'state' | 'outputs'>[];
}

/* ---------- pipelines + lineage ---------- */

export type LineageStatus = 'pending' | 'running' | 'done' | 'stale' | 'failed' | 'editing';
export type LineageKind = 'source' | 'cell' | 'export' | 'snapshot' | 'table';

export interface LineageNode {
  id: string;
  name: string;
  kind: LineageKind;
  status: LineageStatus;
  /** Mono status line, e.g. "source · ✓ 1,284 rows". */
  detail: string;
}

export interface PipelineSummary {
  id: string;
  name: string;
  path: string;
  schedule: string | null;
  last_run_status: RunStatus | null;
  last_run_at: Iso | null;
}

export interface Pipeline extends PipelineSummary {
  title: string;
  git: { branch: string; saved: boolean };
  cells: Cell[];
  lineage: LineageNode[];
}

export interface AskRequest { question: string }
export interface AskAnswer { question: string; answer: string }

/* ---------- runs ---------- */

export type RunStatus = 'passed' | 'failed' | 'running' | 'queued';
export type RunTrigger = 'schedule' | 'file drop' | 'tablet sync' | 'manual';

export interface Run {
  id: string;
  pipeline_id: string;
  pipeline: string;
  trigger: RunTrigger;
  started_at: Iso;
  started_label: string;
  duration_s: number | null;
  status: RunStatus;
  /** Short failure reason, e.g. "test not_null(plot_id)". */
  detail: string | null;
}

export interface RunsWindow {
  window_start: Iso;
  window_end: Iso;
  /** Axis labels left to right, the last one is "now". */
  ticks: string[];
  runs: Run[];
}

export type AttentionKind = 'failed' | 'stale' | 'sync';
export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  link: { label: string; to: string };
}

export interface OverviewData {
  attention: AttentionItem[];
  recent_runs: Run[];
  freshness: TableFreshness[];
}

/* ---------- tables ---------- */

export type Freshness = 'fresh' | 'stale' | 'blocked';
export interface TableFreshness {
  table: string;
  namespace: string;
  name: string;
  state: Freshness;
  label: string;
}

export interface Namespace {
  name: string;
  tables: string[];
}

export interface Column {
  name: string;
  type: string;
  tests: string[];
  from: string | null;
}

export interface Snapshot {
  id: number;
  current: boolean;
  committed_at: Iso;
  committed_label: string;
  rows: number;
}

export interface TableDetail {
  namespace: string;
  name: string;
  format: string;
  rows: number;
  snapshot: number;
  tags: string[];
  sync_target: string | null;
  schema: Column[];
  preview: TableOutput;
  snapshots: Snapshot[];
  lineage: { namespace: string; name: string; self: boolean }[];
}

/* ---------- sync ---------- */

export type SyncTargetKind = 'hub' | 'bucket' | 'usb';
export type SyncTargetState = 'waiting' | 'not_configured' | 'connected' | 'syncing' | 'error';

export interface SyncTarget {
  id: string;
  kind: SyncTargetKind;
  name: string;
  state: SyncTargetState;
  state_label: string;
  detail: string;
}

export interface Bundle {
  id: string;
  tables: string;
  size_bytes: number;
  size_label: string;
  created_at: Iso;
  created_label: string;
  destination: string;
}

export interface BundleHistory {
  id: string;
  route: string;
  sent_label: string;
  result: 'verified' | 'failed';
  result_label: string;
}

export interface NeverSynced {
  table: string;
  reason: string;
}

export interface SyncData {
  targets: SyncTarget[];
  queue: Bundle[];
  history: BundleHistory[];
  never_synced: NeverSynced[];
}

/* ---------- users ---------- */

export interface User {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  you: boolean;
}

/* ---------- settings ---------- */

export const SETTINGS_SECTIONS = [
  'account', 'users', 'modules', 'system', 'backups', 'updates', 'support', 'tokens', 'logs', 'deletion',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export interface Module {
  id: string;
  name: string;
  description: string;
  /** Estimated resident memory in GB when enabled (used for the RAM estimate). */
  ram_gb: number;
  ram_label: string;
  enabled: boolean;
  /** Not toggleable: "always on" or "needs a hub". */
  locked: string | null;
}

export interface KeyValue { label: string; value: string }

export interface ApiToken {
  id: string;
  name: string;
  scope: string;
  last_used_label: string;
  revoked: boolean;
}

export interface CreatedToken {
  token: ApiToken;
  /** Shown once, never retrievable again. */
  secret: string;
}

export type LogLevel = 'error' | 'warning';
export interface ErrorLogEntry {
  id: string;
  at_label: string;
  source: string;
  level: LogLevel;
  message: string;
}

export interface DeletionTarget {
  id: string;
  kind: 'user' | 'dataset';
  label: string;
  purge: { snapshots: number; queued_bundles: number };
}

/** Owner decision: backups go to a second disk and/or USB. */
export interface BackupTarget {
  kind: 'second_disk' | 'usb';
  name: string;
  configured: boolean;
}

export interface SettingsData {
  account: { name: string; role: Role };
  users: User[];
  modules: { total_ram_gb: number; base_ram_gb: number; items: Module[] };
  system: KeyValue[];
  backups: { targets: BackupTarget[]; items: KeyValue[]; last_restore_test: string | null };
  updates: { installed: string; channel: string };
  support: { email: string };
  tokens: ApiToken[];
  logs: { retention_days: number; entries: ErrorLogEntry[] };
  deletion: DeletionTarget[];
}

/* ---------- landing demo (site hero) ---------- */

export type DemoRole = 'analyst' | 'engineer' | 'scientist';

export interface DemoPersona {
  id: DemoRole;
  label: string;
  caption: string;
  notebook: { title: string; path: string; heading: string; body: string; cells: Cell[] };
  /** Each role has its own side panel. */
  side:
    | { kind: 'schema'; table: string; meta: string; columns: { name: string; type: string }[]; idle: string; done: string }
    | { kind: 'lineage'; nodes: LineageNode[] }
    | { kind: 'runs'; columns: string[]; rows: string[][]; appears_on_finish: number };
}

export interface DemoData {
  personas: DemoPersona[];
  step_ms: number;
}
