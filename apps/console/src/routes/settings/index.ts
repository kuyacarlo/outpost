// Lane: console-settings. Every section at /settings/:section.
import { createRoute, lazyRouteComponent, notFound, redirect } from '@tanstack/react-router';
import { SETTINGS_SECTIONS, type SettingsSection } from '@outpost/fixtures/types';
import { appRoute } from '../__root';

export const settingsIndexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings',
  beforeLoad: () => { throw redirect({ to: '/settings/$section', params: { section: 'account' } }); },
});

export const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings/$section',
  beforeLoad: ({ params }) => {
    if (!SETTINGS_SECTIONS.includes(params.section as SettingsSection)) throw notFound();
  },
  component: lazyRouteComponent(() => import('./SettingsPage'), 'SettingsPage'),
});

export const settingsRoutes = [settingsIndexRoute, settingsRoute] as const;
