// Lane: console-notebooks. Notebook list + notebook with Run all.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const notebooksRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/notebooks',
  component: lazyRouteComponent(() => import('./NotebooksPage'), 'NotebooksPage'),
});

export const notebookRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/notebooks/$notebookId',
  component: lazyRouteComponent(() => import('./NotebookPage'), 'NotebookPage'),
});

export const notebookRoutes = [notebooksRoute, notebookRoute] as const;
