import { http } from 'msw';
import { ask, pipelineRun, pipelines, pipelineSummaries } from '@outpost/fixtures';
import { api, notFound, respond } from '../scenario';

export const pipelineHandlers = [
  http.get(api('/pipelines'), ({ request }) => respond(request, pipelineSummaries, [])),
  http.post(api('/pipelines/run-all'), ({ request }) => respond(request, { queued: pipelines.length, label: `Queued ${pipelines.length} pipelines` })),
  http.get(api('/pipelines/:id'), ({ request, params }) => {
    const p = pipelines.find((x) => x.id === params.id);
    return p ? respond(request, p, { ...p, cells: [], lineage: [] }) : notFound('pipeline');
  }),
  // Running takes ~1.2 s like the canvas, then returns fresh counts and outputs.
  http.post(api('/pipelines/:id/run'), ({ request }) => respond(request, pipelineRun, undefined, 1200)),
  http.post(api('/pipelines/:id/ask'), ({ request }) => respond(request, ask)),
];
