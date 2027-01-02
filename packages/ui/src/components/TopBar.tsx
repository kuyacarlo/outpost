import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Logo } from "./Logo";
import styles from "./TopBar.module.css";

export interface TopBarTab {
  label: string;
  href: string;
  /** Optional count shown in mono, e.g. Sync "3". */
  count?: number | string;
}

export interface TopBarProps {
  /** Node name shown after "/" next to the logo. */
  nodeName?: string;
  tabs: TopBarTab[];
  /** Active tab label; matched against tab.label. */
  activeTab?: string;
  /** User display name / link target. */
  userName?: ReactNode;
  userHref?: string;
  /** Help link target. */
  helpHref?: string;
  /** Sign out link target. */
  signOutHref?: string;
  /** Whether to show the sign out action. */
  showSignOut?: boolean;
  logoHref?: string;
}

function TabLink({
  tab,
  active,
  linkProps,
}: {
  tab: TopBarTab;
  active: boolean;
  linkProps?: AnchorHTMLAttributes<HTMLAnchorElement>;
}) {
  return (
    <a
      href={tab.href}
      aria-current={active ? "page" : undefined}
      className={[styles.tab, active ? styles.tabActive : ""].filter(Boolean).join(" ")}
      {...linkProps}
    >
      {tab.label}
      {tab.count !== undefined ? <span className={styles.count}>{tab.count}</span> : null}
    </a>
  );
}

/** App shell top bar: logo, node name, tabs, Help, user, Sign out. No sidebar/status bar. */
export function TopBar({
  nodeName,
  tabs,
  activeTab,
  userName = "[USER NAME]",
  userHref = "#account",
  helpHref = "#support",
  signOutHref = "#signout",
  showSignOut = true,
  logoHref = "#",
}: TopBarProps) {
  return (
    <header className={styles.bar}>
      <a href={logoHref} className={styles.brand}>
        <Logo size={22} />
        {nodeName ? <span className={styles.node}>/ {nodeName}</span> : null}
      </a>
      <nav aria-label="Console" className={styles.nav}>
        {tabs.map((tab) => (
          <TabLink key={tab.label} tab={tab} active={tab.label === activeTab} />
        ))}
      </nav>
      <div className={styles.meta}>
        <a href={helpHref} className={styles.metaLink}>
          Help
        </a>
        <a href={userHref} className={styles.metaLink}>
          {userName}
        </a>
        {showSignOut ? (
          <a href={signOutHref} className={styles.metaLink}>
            Sign out
          </a>
        ) : null}
      </div>
    </header>
  );
}
