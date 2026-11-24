// Root and shell layout routes. Lane routes attach to `appRoute` (with TopBar) or `rootRoute` (bare).
import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, Outlet } from '@tanstack/react-router';
import { AppShell } from '../shell/AppShell';

export interface RouterContext { queryClient: QueryClient }

export const rootRoute = createRootRouteWithContext<RouterContext>()({ component: Outlet });

/** Pathless layout: TopBar + page. Every signed-in screen is a child of this. */
export const appRoute = createRoute({ getParentRoute: () => rootRoute, id: '_app', component: AppShell });
