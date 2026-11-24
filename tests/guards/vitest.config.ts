import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'guards', environment: 'node', include: ['**/*.test.ts'] },
});
