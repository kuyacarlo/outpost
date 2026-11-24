import { http } from 'msw';
import { sync } from '@outpost/fixtures';
import { api, respond } from '../scenario';

export const syncHandlers = [
  http.get(api('/sync'), ({ request }) => respond(request, sync, { ...sync, queue: [], history: [], never_synced: [] })),
  http.post(api('/sync/retry'), ({ request }) => respond(request, { ok: false, label: 'No link. Retrying' })),
  http.post(api('/sync/export-usb'), ({ request }) => respond(request, { ok: true, label: 'Written to field-ssd' })),
];
