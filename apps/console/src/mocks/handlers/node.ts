import { http } from 'msw';
import { node } from '@outpost/fixtures';
import { api, respond } from '../scenario';

export const nodeHandlers = [http.get(api('/node'), ({ request }) => respond(request, node))];
