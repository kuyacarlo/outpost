// Fetch wrapper for the FastAPI backend (`/api/v1`). In this pass MSW answers every call.
import type { ApiError as ApiErrorBody } from '@outpost/fixtures/types';

export const API_BASE = '/api/v1';
export const SCENARIO_HEADER = 'x-mock-scenario';

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody | null) {
    super(body?.detail ?? `Request failed with ${status}`);
  }
}

// `?mock=error` (or `?mock=/sync:empty,/node:ok`) on the page URL forces a mock scenario,
// so loading / empty / error states can be opened directly in a browser or a Playwright test.
function scenario(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('mock');
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const s = scenario();
  if (s) headers.set(SCENARIO_HEADER, s);
  // Absolute URL so the same code runs in the browser and in jsdom tests.
  const url = new URL(`${API_BASE}${path}`, typeof window === 'undefined' ? 'http://localhost' : window.location.origin);
  const res = await fetch(url, { ...init, headers });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body as ApiErrorBody | null);
  return body as T;
}

export const post = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
