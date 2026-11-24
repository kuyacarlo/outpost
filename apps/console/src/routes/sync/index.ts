// Lane: console-data. Hub / bucket / USB, queue, history, never-synced.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const syncRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/sync',
  component: lazyRouteComponent(() => import('./SyncPage'), 'SyncPage'),
});

export const syncRoutes = [syncRoute] as const;
