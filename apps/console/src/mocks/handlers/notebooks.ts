import { http } from 'msw';
import { notebookRun, notebooks, notebookSummaries } from '@outpost/fixtures';
import { api, notFound, respond } from '../scenario';

export const notebookHandlers = [
  http.get(api('/notebooks'), ({ request }) => respond(request, notebookSummaries, [])),
  http.get(api('/notebooks/:id'), ({ request, params }) => {
    const n = notebooks.find((x) => x.id === params.id);
    return n ? respond(request, n, { ...n, cells: [] }) : notFound('notebook');
  }),
  http.post(api('/notebooks/:id/run'), ({ request }) => respond(request, notebookRun, undefined, 1100)),
];
