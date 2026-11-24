import { expect, test } from '@playwright/test';
import { watch } from './offline';

const ROUTES: [string, string][] = [
  ['/', 'Notebooks that run your pipelines, on your own hardware.'],
  ['/docs/', 'Docs'],
  ['/docs/install-offline', 'Install Outpost offline'],
  ['/pilot', 'Pilot program for research centers'],
  ['/privacy', 'Privacy notice'],
  ['/terms', 'Terms of use'],
  ['/no-such-page', 'Page not found'],
];

for (const [path, h1] of ROUTES) {
  test(`site ${path}`, async ({ page }) => {
    const w = watch(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(path === '/no-such-page' ? 404 : 200);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    // Footer links to the legal pages; OG image points at the shipped file.
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', '/og/outpost.png');
    w.check();
  });
}

test('OG image is served locally', async ({ request }) => {
  const res = await request.get('/og/outpost.png');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
});
