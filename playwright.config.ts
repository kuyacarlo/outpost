import { defineConfig, devices } from '@playwright/test';

// Smoke runs against production builds: console via `vite preview`, site via `astro preview`.
// Each web server builds first, so `pnpm e2e` always tests the current source.
export const CONSOLE_URL = 'http://127.0.0.1:4173';
export const SITE_URL = 'http://127.0.0.1:4321';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'console', testMatch: /console\..*spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: CONSOLE_URL } },
    { name: 'site', testMatch: /site\..*spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: SITE_URL } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @outpost/console build && cd apps/console && exec ./node_modules/.bin/vite preview --host 127.0.0.1',
      url: CONSOLE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'pnpm --filter @outpost/site build && cd apps/site && exec ./node_modules/.bin/astro preview --host 127.0.0.1 --ignore-lock',
      url: SITE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
