import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // CLAUDE.md §2: cover services and utils, not full e2e in v1
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/services/**', 'src/utils/**'],
    },
  },
});
