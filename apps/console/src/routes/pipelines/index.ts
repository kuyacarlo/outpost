// Lane: console-notebooks. Pipeline list and the pipeline notebook with lineage + ask.
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { appRoute } from '../__root';

export const pipelinesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/pipelines',
  component: lazyRouteComponent(() => import('./PipelinesPage'), 'PipelinesPage'),
});

export const pipelineRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/pipelines/$pipelineId',
  component: lazyRouteComponent(() => import('./PipelinePage'), 'PipelinePage'),
});

export const pipelineRoutes = [pipelinesRoute, pipelineRoute] as const;
