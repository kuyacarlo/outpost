import { expect, test } from '@playwright/test';
import { watch } from './offline';

// Every console route from docs/HANDOFF.md, with the h1 its stub renders.
const ROUTES: [string, string][] = [
  ['/overview', 'Overview'],
  ['/pipelines', 'Pipelines'],
  ['/pipelines/highland_crop_survey', 'Highland crop survey'],
  ['/tables', 'Tables'],
  ['/tables/clean/join_weather', 'clean.join_weather'],
  ['/notebooks', 'Notebooks'],
  ['/notebooks/yield_vs_rainfall', 'Yield vs rainfall'],
  ['/sync', 'Sync'],
  ['/settings/account', 'Settings'],
  ['/welcome', 'Set up this node'],
  ['/500', 'Something went wrong'],
  ['/login', 'Sign in'],
];

for (const [path, h1] of ROUTES) {
  test(`console ${path}`, async ({ page }) => {
    const w = watch(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    w.check();
  });
}

test('console data comes from the MSW worker in the built app', async ({ page }) => {
  const w = watch(page);
  await page.goto('/overview');
  await expect(page.getByText('/ field-station-01')).toBeVisible();
  await expect(page.getByText('soil_samples failed')).toBeVisible();
  w.check();
});

test('console ?mock=error shows the panel error slot', async ({ page }) => {
  await page.goto('/sync?mock=/sync:error');
  await expect(page.getByRole('alert')).toContainText('Couldn’t load queue');
});
