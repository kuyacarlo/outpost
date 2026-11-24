import { act, render, screen } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { node } from '@outpost/fixtures';
import { App } from '../App';
import { createAppRouter, createQueryClient } from '../router';

async function renderAt(path: string) {
  const queryClient = createQueryClient();
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  await act(async () => { render(<App router={router} queryClient={queryClient} />); });
  return router;
}

// Every route from docs/HANDOFF.md resolves and renders its h1 through the MSW-backed API.
const ROUTES: [string, string | RegExp][] = [
  ['/overview', 'Overview'],
  ['/pipelines', 'Pipelines'],
  ['/pipelines/highland_crop_survey', 'Highland crop survey'],
  ['/tables', 'Tables'],
  ['/tables/clean/join_weather', 'clean.join_weather'],
  ['/notebooks', 'Notebooks'],
  ['/notebooks/yield_vs_rainfall', 'Yield vs rainfall'],
  ['/sync', 'Sync'],
  ['/settings/account', 'Settings'],
  ['/settings/tokens', 'Settings'],
  ['/login', 'Sign in'],
  ['/welcome', 'Set up this node'],
  ['/500', 'Something went wrong'],
];

describe('console routes', () => {
  it.each(ROUTES)('%s renders "%s"', async (path, h1) => {
    await renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: h1 }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('shell shows the node name from the mock API', async () => {
    await renderAt('/overview');
    expect(await screen.findByText(`/ ${node.name}`)).toBeInTheDocument();
  });

  it('redirects / to /overview and /settings to /settings/account', async () => {
    const r = await renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    expect(r.state.location.pathname).toBe('/overview');
    const r2 = await renderAt('/settings');
    await screen.findAllByRole('heading', { level: 1, name: 'Settings' });
    expect(r2.state.location.pathname).toBe('/settings/account');
  });

  it('unknown paths and unknown settings sections show not found', async () => {
    await renderAt('/nope');
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    await renderAt('/settings/nope');
    expect(await screen.findAllByRole('heading', { level: 1, name: 'Page not found' })).not.toHaveLength(0);
  });
});
