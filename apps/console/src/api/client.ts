// Real API client — thin fetch wrappers that route to the local Go backend
// when backendIsReal() is true, otherwise fall back to MSW mock handlers.
import { backendIsReal } from "../api/mode";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public payload?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Base URL for the real Go backend
const REAL_API_BASE = "http://127.0.0.1:8090/api";

// Check if the real backend is active; if so, route to it directly.
// Otherwise the caller (e.g. MSW) should handle the request.
async function requestToBackend<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${REAL_API_BASE}${path}`;
  const res = await fetch(url, {
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      payload = undefined;
    }
    const message =
      (payload as { message?: string } | undefined)?.message ??
      `Request failed (${res.status})`;
    throw new ApiError(res.status, message, payload);
  }
  const body = (await res.json()) as T & { data?: unknown };
  // Handlers wrap payloads in { data: ... }; unwrap when present.
  if (body && typeof body === "object" && "data" in body) {
    return body.data as T;
  }
  return body as T;
}

// Mock latency helper — used by MSW handlers when backend is not real
export function latency(min = 150, max = 400): Promise<void> {
  const ms = min + Math.random() * (max - min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Conditional request dispatcher
async function conditionalRequest<T>(
  path: string,
  init?: RequestInit,
  useRealBackend: boolean = backendIsReal()
): Promise<T> {
  if (useRealBackend) {
    return requestToBackend<T>(path, init);
  }
  // Fall back to regular fetch (MSW will intercept)
  const res = await fetch(path, {
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      payload = undefined;
    }
    const message =
      (payload as { message?: string } | undefined)?.message ??
      `Request failed (${res.status})`;
    throw new ApiError(res.status, message, payload);
  }
  const body = (await res.json()) as T & { data?: unknown };
  if (body && typeof body === "object" && "data" in body) {
    return body.data as T;
  }
  return body as T;
}

export const api = {
  get: <T>(path: string, useRealBackend?: boolean) =>
    conditionalRequest<T>(path, { method: "GET" }, useRealBackend),
  post: <T>(path: string, body?: unknown, useRealBackend?: boolean) =>
    conditionalRequest<T>(
      path,
      {
        method: "POST",
        body: JSON.stringify(body ?? {}),
      },
      useRealBackend,
    ),
  put: <T>(path: string, body?: unknown, useRealBackend?: boolean) =>
    conditionalRequest<T>(
      path,
      {
        method: "PUT",
        body: JSON.stringify(body ?? {}),
      },
      useRealBackend,
    ),
  patch: <T>(path: string, body?: unknown, useRealBackend?: boolean) =>
    conditionalRequest<T>(
      path,
      {
        method: "PATCH",
        body: JSON.stringify(body ?? {}),
      },
      useRealBackend,
    ),
  del: <T>(path: string, body?: unknown, useRealBackend?: boolean) =>
    conditionalRequest<T>(
      path,
      body === undefined
        ? { method: "DELETE" }
        : { method: "DELETE", body: JSON.stringify(body) },
      useRealBackend,
    ),
};