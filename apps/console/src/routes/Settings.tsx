// /settings/:section — all 10 sections as sub-routes via $section param.

import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ConfirmButton, ModuleToggle } from "@outpost/ui";
import { api } from "../api/client";
import { PageHead, MonoTable, QueryGate } from "../components/shared";
import { settings as settingsFx } from "@outpost/fixtures";
import { auth as authFx } from "@outpost/fixtures";
import type {
  ApiToken,
  BackupInfo,
  ErrorLogEntry,
  ModuleInfo,
  SystemInfo,
  User,
} from "@outpost/fixtures";
import panels from "../styles/panels.module.css";

const SECTIONS = [
  { id: "account", label: "Your account" },
  { id: "users", label: "Users" },
  { id: "modules", label: "Modules" },
  { id: "system", label: "System" },
  { id: "backups", label: "Backups" },
  { id: "updates", label: "Updates" },
  { id: "support", label: "Support" },
  { id: "tokens", label: "API tokens" },
  { id: "logs", label: "Error log" },
  { id: "deletion", label: "Delete data" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

function Panel({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section
      style={{ border: "0.0625rem solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--surface)", overflow: "hidden" }}
      aria-label={title}
    >
      <header style={{ padding: "0.875rem 1.125rem", borderBottom: "0.0625rem solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.625rem" }}>
        <h2 style={{ margin: 0, fontSize: "1rem", letterSpacing: "-0.01em" }}>{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

function Row({ label, value, accent }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div className="kv">
      <span className="kvLabel">{label}</span>
      <span className="kvValue" style={accent ? { color: "var(--danger)" } : undefined}>{value}</span>
    </div>
  );
}

function AccountSection() {
  const [pwOpen, setPwOpen] = useState(true);
  const [pwDone, setPwDone] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(
    () => (document.documentElement.dataset.theme as "dark" | "light") ?? "dark",
  );
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("outpost-theme", next);
    } catch {
      /* ignore */
    }
  };
  const onPw = async (e: FormEvent) => {
    e.preventDefault();
    await api.post("/api/settings/password", {});
    setPwOpen(false);
    setPwDone(true);
  };
  return (
    <Panel title="Your account">
      <div className="panelBody" style={{ minHeight: "18rem" }}>
        <Row label="Name" value={settingsFx.account.user.displayName} />
        <Row label="Role" value={settingsFx.account.user.role} />
        <Row label="Theme" value={theme} />
        <Button variant="secondary" onClick={toggleTheme} style={{ alignSelf: "flex-start" }}>
          {theme === "dark" ? "Switch to light" : "Switch to dark"}
        </Button>
        {pwOpen ? (
          <form onSubmit={onPw} style={{ display: "flex", flexDirection: "column", gap: "0.75rem", maxWidth: "26rem" }}>
            <h3 style={{ margin: 0, fontSize: "1.0625rem" }}>Change password</h3>
            {["Current password", "New password", "Repeat new password"].map((label, i) => (
              <div key={label} className="field">
                <label className="fieldLabel" htmlFor={`pw-${i}`}>{label}</label>
                <input id={`pw-${i}`} type="password" required className="input" autoComplete={i === 0 ? "current-password" : "new-password"} />
              </div>
            ))}
            <Button type="submit" variant="secondary" style={{ alignSelf: "flex-start" }}>
              Change password
            </Button>
          </form>
        ) : null}
        {pwDone ? (
          <p role="status" style={{ margin: 0, display: "flex", gap: "0.625rem" }}>
            <span style={{ color: "var(--success)" }} aria-hidden="true">✓</span>
            {settingsFx.account.passwordChange.doneMessage}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

function UsersSection() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-users"],
    queryFn: () => api.get<{ data: User[] }>("/api/settings/users"),
  });
  const [issued, setIssued] = useState<Record<string, string>>({});
  const [inviteLabel, setInviteLabel] = useState("Add user");
  const users = data?.data ?? authFx.users;

  const issueCode = async (username: string) => {
    const res = await api.post<{ code: string }>(`/api/settings/users/${encodeURIComponent(username)}/reset-code`);
    setIssued((p) => ({ ...p, [username]: res.code }));
  };

  return (
    <Panel
      title="Users"
      actions={
        <Button
          variant="secondary"
          onClick={() => setInviteLabel(settingsFx.users.invite.issued)}
        >
          {inviteLabel}
        </Button>
      }
    >
      <QueryGate isPending={isPending} isError={isError} error={error} isEmpty={!users.length} empty="No users.">
        <MonoTable label="Users" head={["user", "role", "status", "actions"]}>
          {users.map((u) => (
            <tr key={u.id}>
              <td>
                {u.displayName}
                {u.username === "admin" ? " (you)" : ""}
              </td>
              <td className="muted">{u.role}</td>
              <td style={{ color: u.status === "active" ? "var(--success)" : "var(--text-muted)" }}>
                {u.status === "active" ? "✓ active" : `○ ${u.status}`}
              </td>
              <td style={{ textAlign: "right" }}>
                {u.username !== "admin" ? (
                  <button
                    type="button"
                    className="smallButton"
                    onClick={() => void issueCode(u.username)}
                  >
                    {issued[u.username] ?? "Issue reset code"}
                  </button>
                ) : (
                  <span className="subtle">none</span>
                )}
              </td>
            </tr>
          ))}
        </MonoTable>
        <p className="muted" style={{ padding: "0.875rem 1.125rem", margin: 0 }}>
          Only admins can change modules, system settings, users and data policies.
        </p>
      </QueryGate>
    </Panel>
  );
}

function ramEstimate(modules: ModuleInfo[]): string {
  const weights: Record<string, number> = {
    notebooks: 0.3,
    experiments: 0.75,
    "ai-assistant": 6.5,
    dashboards: 1.0,
    "classic-tables": 0.3,
    core: 1.0,
  };
  const total = modules.reduce((t, m) => t + (m.enabled ? (weights[m.id] ?? 0) : 0), 0);
  return `~${total.toFixed(1)} GB of 16 GB`;
}

function ModulesSection() {
  const qc = useQueryClient();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-modules"],
    queryFn: () => api.get<{ data: ModuleInfo[] }>("/api/settings/modules"),
  });
  const modules = data?.data ?? settingsFx.modules;

  const toggle = async (m: ModuleInfo, enabled: boolean) => {
    await api.patch(`/api/settings/modules/${m.id}`, { enabled });
    void qc.invalidateQueries({ queryKey: ["settings-modules"] });
  };

  return (
    <Panel title="Modules">
      <QueryGate isPending={isPending} isError={isError} error={error} isEmpty={!modules.length} empty="No modules.">
        <div className={panels.panelRows}>
          {modules.map((m) => (
            <ModuleToggle
              key={m.id}
              name={m.name}
              description={m.description}
              ram={m.ramEstimate}
              checked={m.enabled}
              onCheckedChange={(v) => void toggle(m, v)}
              stateLabel={m.enabled ? "enabled" : "disabled"}
              disabled={m.alwaysOn}
              status={m.alwaysOn ? "always on" : undefined}
              aria-label={`${m.name} module`}
            />
          ))}
          <p className="meta" style={{ padding: "0.875rem 1.125rem", margin: 0 }}>
            estimated RAM with this selection: {ramEstimate(modules)}
          </p>
        </div>
      </QueryGate>
    </Panel>
  );
}

function SystemSection() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-system"],
    queryFn: () => api.get<SystemInfo>("/api/settings/system"),
  });
  const sys = data ?? settingsFx.system;
  return (
    <Panel title="System">
      <QueryGate isPending={isPending} isError={isError} error={error}>
        <div className="panelBody" style={{ gap: "0.875rem" }}>
          <Row label="Version" value={sys.version} />
          <Row label="Storage" value={`${sys.storage.free} free of ${sys.storage.total}`} />
          <Row label="Notebook kernels" value={sys.kernels} />
          <Row label="Lakehouse" value={sys.storage.lakehouse} />
          <Row label="UPS" value={`${sys.ups.detected ? "detected" : "none"} · ${sys.ups.type} · ${sys.ups.interface}`} />
          <Row label="Shut down cleanly below" value={sys.shutdownBelow} />
          <Row label="Defer scheduled runs below" value={sys.deferRunsBelow} />
          <Row label="Last integrity check" value={sys.lastIntegrityCheck} />
        </div>
      </QueryGate>
    </Panel>
  );
}

function BackupsSection() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-backups"],
    queryFn: () => api.get<BackupInfo>("/api/settings/backups"),
  });
  const [backupLabel, setBackupLabel] = useState("Back up now");
  const [restoreLabel, setRestoreLabel] = useState("Test restore to a spare disk");
  const bk = data ?? settingsFx.backups;
  const [restorePassed, setRestorePassed] = useState(false);
  return (
    <Panel title="Backups">
      <QueryGate isPending={isPending} isError={isError} error={error}>
        <div className="panelBody" style={{ gap: "0.875rem" }}>
          <Row label="Target" value={bk.target} />
          <Row label="Schedule" value={bk.schedule} />
          <Row label="Last backup" value={bk.lastBackup} />
          <Row
            label="Last restore test"
            value={restorePassed ? "today · passed" : bk.lastRestoreTest}
            accent={!restorePassed}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
            <Button variant="secondary" onClick={() => setBackupLabel("Written to field-ssd")}>
              {backupLabel}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setRestorePassed(true);
                setRestoreLabel("Restore test passed");
              }}
            >
              {restoreLabel}
            </Button>
          </div>
        </div>
      </QueryGate>
    </Panel>
  );
}

function UpdatesSection() {
  const [label, setLabel] = useState(settingsFx.updates.actions.idle);
  return (
    <Panel title="Updates">
      <div className="panelBody" style={{ gap: "0.75rem" }}>
        <p className="muted" style={{ margin: 0 }}>
          Installed {settingsFx.updates.installed}. {settingsFx.updates.copy}
        </p>
        <Button variant="secondary" onClick={() => setLabel(settingsFx.updates.actions.noBundle)}>
          {label}
        </Button>
      </div>
    </Panel>
  );
}

function SupportSection() {
  const [label, setLabel] = useState(settingsFx.support.action.idle);
  const exportDiag = async () => {
    const res = await fetch("/api/diagnostics");
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "outpost-diagnostics.json";
    a.click();
    URL.revokeObjectURL(url);
    setLabel(settingsFx.support.action.done);
  };
  return (
    <Panel title="Support">
      <div className="panelBody" style={{ gap: "0.75rem" }}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
          Email {settingsFx.support.email} from any connected machine. Attach a diagnostics file: it holds logs and versions, never table data.
        </p>
        <Button variant="secondary" onClick={() => void exportDiag()}>
          {label}
        </Button>
      </div>
    </Panel>
  );
}

function TokensSection() {
  const qc = useQueryClient();
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-tokens"],
    queryFn: () => api.get<{ data: ApiToken[] }>("/api/settings/api-tokens"),
  });
  const tokens = data?.data ?? settingsFx.apiTokens;
  const [newToken, setNewToken] = useState<ApiToken | null>(null);
  const [revoked, setRevoked] = useState<Record<string, boolean>>({});

  const create = async () => {
    const res = await api.post<{ data: ApiToken }>("/api/settings/api-tokens", {
      name: "cli · new",
      scopes: ["read"],
    });
    setNewToken(res.data);
    void qc.invalidateQueries({ queryKey: ["settings-tokens"] });
  };

  const revoke = async (id: string) => {
    await api.post(`/api/settings/api-tokens/${id}/revoke`);
    setRevoked((p) => ({ ...p, [id]: true }));
    void qc.invalidateQueries({ queryKey: ["settings-tokens"] });
  };

  return (
    <Panel
      title="API tokens"
      actions={
        <Button variant="secondary" onClick={() => void create()}>
          {newToken ? "Token created" : "Create token"}
        </Button>
      }
    >
      <QueryGate isPending={isPending} isError={isError} error={error} isEmpty={!tokens.length} empty="No tokens.">
        <div className="panelBody" style={{ gap: "0.75rem" }}>
          <p className="muted" style={{ margin: 0 }}>
            For the CLI and editor integrations. Each token is scoped and shown once.
          </p>
          {newToken?.secret ? (
            <p role="status" className="mono" style={{ margin: 0, color: "var(--text)" }}>
              {newToken.secret} <span className="subtle">· copy it now, it will not be shown again</span>
            </p>
          ) : null}
          {tokens.map((t) => (
            <div
              key={t.id}
              style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", paddingBottom: "0.625rem", borderBottom: "0.0625rem solid var(--border)" }}
            >
              <span style={{ display: "flex", flexDirection: "column" }}>
                <span className="mono" style={{ color: t.revoked || revoked[t.id] ? "var(--text-subtle)" : "var(--text)" }}>
                  {t.name}
                </span>
                <span className="meta">
                  {t.scopes.join(" + ")} · {t.lastUsedAt ? `last used ${new Date(t.lastUsedAt).toLocaleDateString()}` : "never used"}
                  {t.revoked || revoked[t.id] ? " · revoked" : ""}
                </span>
              </span>
              {!(t.revoked || revoked[t.id]) ? (
                <ConfirmButton
                  label="Revoke"
                  confirmLabel="Confirm revoke"
                  onConfirm={() => void revoke(t.id)}
                  variant="secondary"
                />
              ) : (
                <span className="subtle">revoked</span>
              )}
            </div>
          ))}
        </div>
      </QueryGate>
    </Panel>
  );
}

function LogsSection() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["settings-logs"],
    queryFn: () => api.get<{ data: ErrorLogEntry[] }>("/api/settings/error-log"),
  });
  const entries = data?.data ?? settingsFx.errorLog;
  return (
    <Panel title="Error log">
      <QueryGate isPending={isPending} isError={isError} error={error} isEmpty={!entries.length} empty="No errors logged.">
        <div className="panelBody" style={{ gap: "0.75rem" }}>
          <p className="muted" style={{ margin: 0 }}>
            Kept on this node for 30 days. Nothing is sent anywhere.
          </p>
          <ul className="logList">
            {entries.map((e, i) => (
              <li key={i} className="logItem">
                <span className="mono" style={{ color: e.level === "error" ? "var(--danger)" : e.level === "warning" ? "var(--text-subtle)" : "var(--text-muted)" }}>
                  {e.at} · {e.source} · {e.level}
                </span>
                <span className="muted">{e.message}</span>
              </li>
            ))}
          </ul>
        </div>
      </QueryGate>
    </Panel>
  );
}

function DeleteSection() {
  const [target, setTarget] = useState(settingsFx.deleteData.targets[0]);
  const [armed, setArmed] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <Panel title="Delete data">
      <div className="panelBody" style={{ gap: "0.75rem" }}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
          {settingsFx.deleteData.copy}
        </p>
        <label className="fieldLabel" htmlFor="del-target">User or dataset</label>
        <select
          id="del-target"
          className="input"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setArmed(false);
            setDone(false);
          }}
        >
          {settingsFx.deleteData.targets.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        {armed && !done ? (
          <p role="alert" style={{ margin: 0, color: "var(--danger)" }}>
            {settingsFx.deleteData.flow.warning}
          </p>
        ) : null}
        <button
          type="button"
          className="dangerButton"
          disabled={done}
          onClick={async () => {
            if (done) return;
            if (!armed) {
              setArmed(true);
              return;
            }
            await api.del("/api/settings/delete-data");
            setDone(true);
            setArmed(false);
          }}
        >
          {done
            ? settingsFx.deleteData.flow.done
            : armed
              ? settingsFx.deleteData.flow.confirm
              : settingsFx.deleteData.flow.idle}
        </button>
      </div>
    </Panel>
  );
}

export function SettingsPage() {
  const { section = "account" } = useParams({ strict: false }) as { section: string };
  const active = (SECTIONS.some((s) => s.id === section) ? section : "account") as SectionId;

  const content: Record<SectionId, ReactNode> = {
    account: <AccountSection />,
    users: <UsersSection />,
    modules: <ModulesSection />,
    system: <SystemSection />,
    backups: <BackupsSection />,
    updates: <UpdatesSection />,
    support: <SupportSection />,
    tokens: <TokensSection />,
    logs: <LogsSection />,
    deletion: <DeleteSection />,
  };

  return (
    <>
      <PageHead title="Settings" />
      <div className="twoCol" style={{ alignItems: "flex-start" }}>
        <nav className="settingsNav" aria-label="Settings">
          {SECTIONS.map((s) => (
            <Link
              key={s.id}
              to="/settings/$section"
              params={{ section: s.id }}
              aria-current={active === s.id ? "page" : undefined}
            >
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="colMain" style={{ flexBasis: "40rem" }}>
          {content[active]}
        </div>
      </div>
    </>
  );
}
