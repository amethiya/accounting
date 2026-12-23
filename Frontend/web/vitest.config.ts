import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/setupTests.ts'],
      globals: false,
      // The longer form tests need more than the default 5 seconds on a busy machine.
      testTimeout: 15_000,
    },
  }),
);
