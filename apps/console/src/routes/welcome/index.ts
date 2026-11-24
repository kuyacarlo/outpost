// Lane: console-auth. First-run checklist and empty states.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const welcomeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/welcome',
  component: lazyRouteComponent(() => import('./WelcomePage'), 'WelcomePage'),
});

export const welcomeRoutes = [welcomeRoute] as const;
