import { http } from 'msw';
import { tables } from '@outpost/fixtures';
import { api, notFound, respond } from '../scenario';

export const tableHandlers = [
  http.get(api('/tables'), ({ request }) => respond(request, tables.namespaces, [])),
  http.get(api('/tables/:ns/:table'), ({ request, params }) => {
    const t = tables.details.find((d) => d.namespace === params.ns && d.name === params.table);
    return t ? respond(request, t) : notFound('table');
  }),
  http.post(api('/tables/:ns/:table/export'), ({ request }) => respond(request, { path: 'exports/', label: 'Exported to exports/' })),
];
