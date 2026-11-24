// Central route registry: the only file every console lane touches, one line each.
import { createRoute, redirect } from '@tanstack/react-router';
import { appRoute, rootRoute } from './__root';
import { errorRoutes } from './error';
import { loginRoutes } from './login';
import { notebookRoutes } from './notebooks';
import { overviewRoutes } from './overview';
import { pipelineRoutes } from './pipelines';
import { settingsRoutes } from './settings';
import { syncRoutes } from './sync';
import { tableRoutes } from './tables';
import { welcomeRoutes } from './welcome';

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => { throw redirect({ to: '/overview' }); },
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  ...loginRoutes,
  appRoute.addChildren([
    ...overviewRoutes,
    ...pipelineRoutes,
    ...tableRoutes,
    ...notebookRoutes,
    ...syncRoutes,
    ...settingsRoutes,
    ...welcomeRoutes,
    ...errorRoutes,
  ]),
]);
