// Lane: console-auth. 500 page (also the router's error component) and console 404.
import { createRoute } from '@tanstack/react-router';
import { appRoute } from '../__root';
import { ErrorPage } from './ErrorPage';

export const errorRoute = createRoute({ getParentRoute: () => appRoute, path: '/500', component: ErrorPage });

export const errorRoutes = [errorRoute] as const;
