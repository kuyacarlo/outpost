import type { ReactNode } from 'react';
import { Logo } from '../Logo/Logo';
import styles from './TopBar.module.css';

export interface TopBarTab {
  id: string;
  label: string;
  href: string;
  /** Count shown after the label, e.g. queued sync bundles. */
  badge?: number | string;
}

export interface TopBarLinkProps {
  href: string;
  className?: string;
  'aria-current'?: 'page';
  children: ReactNode;
}

export interface TopBarProps {
  nodeName: string;
  homeHref: string;
  tabs: TopBarTab[];
  activeTab?: string;
  user: { name: string; href: string };
  helpHref: string;
  onSignOut: () => void;
  signOutLabel?: string;
  /** Router integration: render links with the app's Link component. Defaults to <a>. */
  renderLink?: (props: TopBarLinkProps) => ReactNode;
}

const defaultLink = ({ href, children, ...rest }: TopBarLinkProps) => <a href={href} {...rest}>{children}</a>;

// App shell bar: logo, "/ node", tabs, Help, user, Sign out. No machine vitals here.
export function TopBar({ nodeName, homeHref, tabs, activeTab, user, helpHref, onSignOut, signOutLabel = 'Sign out', renderLink = defaultLink }: TopBarProps) {
  return (
    <header className={styles.bar}>
      {renderLink({
        href: homeHref,
        className: styles.brand,
        children: (<><Logo wordmark /><span className={styles.node}>/ {nodeName}</span></>),
      })}
      <nav aria-label="Console" className={styles.tabs}>
        {tabs.map((t) => (
          <span key={t.id}>
            {renderLink({
              href: t.href,
              className: styles.tab,
              'aria-current': t.id === activeTab ? 'page' : undefined,
              children: (<>{t.label}{t.badge !== undefined && <span className={styles.badge}>{t.badge}</span>}</>),
            })}
          </span>
        ))}
      </nav>
      <div className={styles.user}>
        {renderLink({ href: helpHref, children: 'Help' })}
        {renderLink({ href: user.href, children: user.name })}
        <button type="button" className={styles.signout} onClick={onSignOut}>{signOutLabel}</button>
      </div>
    </header>
  );
}
