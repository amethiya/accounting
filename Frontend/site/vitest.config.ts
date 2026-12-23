import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

export default defineConfig((env) =>
  mergeConfig(viteConfig(env), defineConfig({ test: { environment: 'jsdom', setupFiles: ['./src/setupTests.ts'], globals: false } })),
);
