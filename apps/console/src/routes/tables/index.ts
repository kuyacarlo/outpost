// Lane: console-data. Catalog tree and table detail tabs.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const tablesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/tables',
  component: lazyRouteComponent(() => import('./TablesPage'), 'TablesPage'),
});

export const tableRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/tables/$namespace/$table',
  component: lazyRouteComponent(() => import('./TablePage'), 'TablePage'),
});

export const tableRoutes = [tablesRoute, tableRoute] as const;
