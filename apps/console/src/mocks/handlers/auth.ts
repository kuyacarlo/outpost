import { http, HttpResponse } from 'msw';
import { auth, settingsActions } from '@outpost/fixtures';
import type { LoginRequest } from '@outpost/fixtures/types';
import { api, respond } from '../scenario';

// Mock rule: username "locked" gets the lockout response; anything else signs in.
export const authHandlers = [
  http.get(api('/session'), ({ request }) => respond(request, auth.session, auth.signed_out)),
  http.post(api('/auth/login'), async ({ request }) => {
    const body = (await request.json()) as LoginRequest;
    if (body.username === 'locked') return HttpResponse.json(auth.locked, { status: 429 });
    return respond(request, auth.login_ok);
  }),
  http.post(api('/auth/logout'), () => new HttpResponse(null, { status: 204 })),
  http.post(api('/auth/reset'), ({ request }) => respond(request, auth.reset_ok)),
  http.post(api('/auth/setup'), ({ request }) => respond(request, auth.setup_ok)),
  http.post(api('/diagnostics'), ({ request }) => respond(request, settingsActions.diagnostics)),
];
