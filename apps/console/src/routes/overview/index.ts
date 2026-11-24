// Lane: console-data. 24h run timeline, needs attention, recent runs, table freshness.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const overviewRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/overview',
  component: lazyRouteComponent(() => import('./OverviewPage'), 'OverviewPage'),
});

export const overviewRoutes = [overviewRoute] as const;
