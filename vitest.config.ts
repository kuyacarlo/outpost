import { defineConfig } from 'vitest/config';

// One `pnpm test` runs every workspace project plus the repo guards.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/console', 'tests/guards'],
  },
});
