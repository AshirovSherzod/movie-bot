import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // CLAUDE.md §2: cover services and utils, not full e2e in v1
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    /**
     * Anything that reaches the logger pulls in the config module, which
     * validates the environment at import time and exits when it is incomplete
     * (CLAUDE.md §7). That is the correct behaviour for a real boot, so tests
     * are given a valid throwaway environment rather than the fail-fast being
     * softened. None of these values reach a real service.
     */
    env: {
      BOT_TOKEN: '123456789:AAFtesttesttesttesttesttesttesttest',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      ADMIN_IDS: '111,222',
      NODE_ENV: 'test',
    },
    coverage: {
      provider: 'v8',
      include: ['src/services/**', 'src/utils/**', 'src/bot/middlewares/**'],
    },
  },
});
