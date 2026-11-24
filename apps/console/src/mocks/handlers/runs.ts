import { http } from 'msw';
import { overview, runs } from '@outpost/fixtures';
import { api, respond } from '../scenario';

export const runHandlers = [
  http.get(api('/runs'), ({ request }) => respond(request, runs, { ...runs, runs: [] })),
  http.get(api('/overview'), ({ request }) => respond(request, overview, { attention: [], recent_runs: [], freshness: [] })),
];
