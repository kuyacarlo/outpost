// Mock scenarios, picked per request from the x-mock-scenario header (set from `?mock=` by api/client.ts).
// Value: "error" for every call, or "/sync:empty,/node:ok" to target paths by prefix (after /api/v1).
import { delay, HttpResponse } from 'msw';
import { settingsActions } from '@outpost/fixtures';
import { API_BASE, SCENARIO_HEADER } from '../api/client';

export type Scenario = 'ok' | 'empty' | 'error' | 'slow' | 'loading';
const KNOWN: Scenario[] = ['ok', 'empty', 'error', 'slow', 'loading'];

export function scenarioFor(request: Request): Scenario {
  const raw = request.headers.get(SCENARIO_HEADER);
  if (!raw) return 'ok';
  const path = new URL(request.url).pathname.replace(API_BASE, '');
  for (const part of raw.split(',').map((s) => s.trim())) {
    const [a, b] = part.includes(':') ? part.split(':') : [null, part];
    if ((a === null || path.startsWith(a)) && KNOWN.includes(b as Scenario)) return b as Scenario;
  }
  return 'ok';
}

/** Respond with `data`, or the empty / error / slow / never-resolving variant the scenario asks for. */
export async function respond<T>(request: Request, data: T, empty?: T, ms = 150) {
  const s = scenarioFor(request);
  if (s === 'loading') await delay('infinite');
  await delay(s === 'slow' ? 2500 : ms);
  if (s === 'error') return HttpResponse.json(settingsActions.error, { status: 500 });
  return HttpResponse.json((s === 'empty' && empty !== undefined ? empty : data) as never);
}

export const notFound = (what: string) =>
  HttpResponse.json({ detail: `${what} not found`, error_id: 'e-404' }, { status: 404 });

/** Handler path pattern for an API route, matching any origin. */
export const api = (path: string) => `*${API_BASE}${path}`;
