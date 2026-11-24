// Lane: console-auth. Sign in, reset by code, first-boot admin, locked out. No TopBar.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { rootRoute } from '../__root';

export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: lazyRouteComponent(() => import('./LoginPage'), 'LoginPage'),
});

export const loginRoutes = [loginRoute] as const;
