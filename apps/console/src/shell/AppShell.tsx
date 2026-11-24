import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { TopBar, type TopBarLinkProps } from '@outpost/ui';
import { logout, sessionQuery } from '../api/auth';
import { nodeQuery } from '../api/node';
import { syncQuery } from '../api/sync';

const TABS = [
  { id: 'overview', label: 'Overview', href: '/overview' },
  { id: 'pipelines', label: 'Pipelines', href: '/pipelines' },
  { id: 'tables', label: 'Tables', href: '/tables' },
  { id: 'notebooks', label: 'Notebooks', href: '/notebooks' },
  { id: 'sync', label: 'Sync', href: '/sync' },
  { id: 'settings', label: 'Settings', href: '/settings/account' },
];

const RouterLink = ({ href, children, ...rest }: TopBarLinkProps) => <Link to={href} {...rest}>{children}</Link>;

// Console chrome: TopBar over the routed page. Node name, user and sync count come from the API.
export function AppShell() {
  const node = useQuery(nodeQuery);
  const session = useQuery(sessionQuery);
  const sync = useQuery(syncQuery);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active = TABS.find((t) => path.startsWith(`/${t.id}`))?.id;
  const queued = sync.data?.queue.length;
  return (
    <>
      <TopBar
        nodeName={node.data?.name ?? ''}
        homeHref="/overview"
        tabs={TABS.map((t) => (t.id === 'sync' && queued ? { ...t, badge: queued } : t))}
        activeTab={active}
        user={{ name: session.data?.user?.name ?? '', href: '/settings/account' }}
        helpHref="/settings/support"
        onSignOut={async () => { await logout().catch(() => null); void navigate({ to: '/login' }); }}
        renderLink={RouterLink}
      />
      <Outlet />
    </>
  );
}
