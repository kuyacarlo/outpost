import type {
  ApiToken,
  BackupInfo,
  ErrorLogEntry,
  ModuleInfo,
  SystemInfo,
  User,
} from "./types.js";

// Mirrors Settings.dc.html sections: account, users, modules, system,
// backups, updates, support, API tokens, error log, delete-data flow.

export const account = {
  user: {
    username: "admin",
    displayName: "[USER NAME]",
    role: "admin",
  } satisfies Partial<User>,
  passwordChange: {
    fields: ["current", "new", "confirm"] as const,
    doneMessage: "Password changed. Your other sessions were signed out.",
  },
};

export const users = {
  list: [
    { username: "[USER NAME]", role: "admin", status: "✓ active", isYou: true },
    { username: "[RESEARCHER]", role: "analyst", status: "✓ active", isYou: false },
    { username: "[RESEARCH ASSISTANT]", role: "viewer", status: "○ disabled", isYou: false },
  ],
  invite: {
    idle: "Add user",
    issued: "Code H4P-8TX, valid 24 h",
  },
};

export const modules: ModuleInfo[] = [
  {
    id: "core",
    name: "Core",
    description: "Control plane, scheduler, worker, table catalog, object storage.",
    ramEstimate: "~1 GB idle",
    enabled: true,
    alwaysOn: true,
  },
  {
    id: "notebooks",
    name: "Reactive notebooks",
    description: "Python notebooks stored as plain files.",
    ramEstimate: "~300 MB",
    enabled: true,
  },
  {
    id: "experiments",
    name: "Experiment tracking",
    description: "Run logs, metrics and artifacts for model experiments.",
    ramEstimate: "~750 MB",
    enabled: true,
  },
  {
    id: "ai-assistant",
    name: "Assistant",
    description: "Optional local model for asking about pipelines.",
    ramEstimate: "~6.5 GB",
    enabled: true,
  },
  {
    id: "dashboards",
    name: "Dashboards",
    description: "Saved chart views over catalog tables.",
    ramEstimate: "~1 GB",
    enabled: false,
  },
  {
    id: "classic-tables",
    name: "Classic table views",
    description: "Spreadsheet-style grid for browsing raw tables.",
    ramEstimate: "~300 MB",
    enabled: false,
  },
];

export const system: SystemInfo = {
  version: "0.4.2",
  storage: { free: "412 GB", total: "1 TB", lakehouse: "188 GB" },
  kernels: "one container per user · no network",
  ups: { detected: true, type: "LiFePO4", interface: "USB status" },
  shutdownBelow: "15%",
  deferRunsBelow: "30%",
  lastIntegrityCheck: "today 06:02 · passed",
};

export const backups: BackupInfo = {
  target: "USB · field-ssd",
  schedule: "daily 03:00",
  lastBackup: "today 03:00 · 188 GB",
  lastRestoreTest: "never · needs a test",
};

export const updates = {
  installed: "0.4.2",
  copy: "Updates arrive as one signed file on a USB drive.",
  actions: {
    idle: "Apply update bundle from USB",
    noBundle: "No bundle on the drive",
  },
};

export const support = {
  email: "dpo@outpost.example",
  copy: "Email dpo@outpost.example from any connected machine. Attach a diagnostics file: it holds logs and versions, never table data.",
  action: {
    idle: "Export diagnostics",
    done: "Written to field-ssd",
  },
};

export const apiTokens: ApiToken[] = [
  {
    id: "tok-cli-ana",
    name: "cli · ana-laptop",
    scopes: ["read", "run"],
    createdAt: "2026-10-14T10:00:00Z",
    lastUsedAt: "2026-11-27T09:58:00Z",
    revoked: false,
  },
  {
    id: "tok-ci-nightly",
    name: "ci · nightly-export",
    scopes: ["read"],
    createdAt: "2026-09-02T08:00:00Z",
    lastUsedAt: "2026-11-20T02:00:00Z",
    revoked: false,
  },
  {
    id: "tok-new",
    name: "cli · field-tablet",
    scopes: ["read"],
    createdAt: "2026-11-27T11:00:00Z",
    lastUsedAt: null,
    revoked: false,
    secret: "otp_4f9c…a21e", // shown once
  },
];

export const errorLog: ErrorLogEntry[] = [
  {
    at: "10:03",
    source: "soil_samples",
    level: "error",
    message: "Test not_null(plot_id) failed on 3 rows.",
  },
  {
    at: "09:41",
    source: "sync",
    level: "warning",
    message: "Hub unreachable, retrying every 10 min.",
  },
  {
    at: "Nov 22",
    source: "kernel ana",
    level: "error",
    message: "Out of memory at 6 GB; kernel restarted.",
  },
];

export const deleteData = {
  copy: "Deletes a user or dataset everywhere: tables, old snapshots, the sync queue and unsent USB bundles. This cannot be undone.",
  targets: ["user · [FORMER RESEARCHER]", "dataset · raw.consent_withdrawn"],
  flow: {
    idle: "Delete permanently",
    confirm: "Confirm delete",
    done: "Deleted · purge logged",
    warning: "Press again to confirm. 14 snapshots and 1 queued bundle will be purged.",
  },
};

export const settings = {
  account,
  users,
  modules,
  system,
  backups,
  updates,
  support,
  apiTokens,
  errorLog,
  deleteData,
};
