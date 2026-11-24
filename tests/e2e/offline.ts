import { expect, type Page } from '@playwright/test';

/** Record every request host and page error; assert none left localhost. */
export function watch(page: Page) {
  const foreign: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    const { hostname, protocol } = new URL(r.url());
    if ((protocol === 'http:' || protocol === 'https:') && !['127.0.0.1', 'localhost'].includes(hostname)) foreign.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // The 404 page's own document status is expected; any other failed load is not.
    if (m.text().includes('status of 404') && m.location().url === page.url()) return;
    errors.push(m.text());
  });
  return {
    check() {
      expect(foreign, 'requests to non-local hosts').toEqual([]);
      expect(errors, 'page errors').toEqual([]);
    },
  };
}
