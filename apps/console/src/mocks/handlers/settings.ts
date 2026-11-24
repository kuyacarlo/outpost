import { http, HttpResponse } from 'msw';
import { settings, settingsActions, users } from '@outpost/fixtures';
import { SETTINGS_SECTIONS, type SettingsSection } from '@outpost/fixtures/types';
import { api, notFound, respond } from '../scenario';

export const settingsHandlers = [
  http.get(api('/settings'), ({ request }) => respond(request, settings)),
  http.get(api('/settings/:section'), ({ request, params }) => {
    const s = params.section as SettingsSection;
    return SETTINGS_SECTIONS.includes(s) ? respond(request, settings[s]) : notFound('settings section');
  }),
  http.post(api('/settings/tokens'), ({ request }) => respond(request, settingsActions.created_token)),
  http.delete(api('/settings/tokens/:id'), () => new HttpResponse(null, { status: 204 })),
  http.post(api('/settings/backups'), ({ request }) => respond(request, settingsActions.backup)),
  http.post(api('/settings/backups/restore-test'), ({ request }) => respond(request, settingsActions.restore_test)),
  http.post(api('/settings/updates/apply'), ({ request }) => respond(request, settingsActions.update)),
  http.post(api('/settings/deletion/:id'), ({ request }) => respond(request, { ok: true, label: 'Deleted · purge logged' })),
  http.get(api('/users'), ({ request }) => respond(request, users, [])),
  http.post(api('/users'), ({ request }) => respond(request, settingsActions.invite_code)),
  http.post(api('/users/:id/reset-code'), ({ request }) => respond(request, settingsActions.reset_code)),
];
