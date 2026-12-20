import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // The repo-root .env holds VITE_API_URL for both portals.
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [react()],
  // T-4219: lucide-react stamps an identical licence banner on every icon module; 'eof' keeps each distinct licence once at the end of the chunk instead of ~100 repeats (notices are kept, not dropped).
  esbuild: { legalComments: 'eof' },
  build: {
    target: 'es2022',
    rollupOptions: {
      // T-4219: web-only equivalent of "sideEffects": false for the workspace packages (their
      // modules have no import-time side effects), so unused barrel exports are dropped from the
      // web bundle without touching the packages' manifests or the admin portal's build.
      treeshake: {
        moduleSideEffects: (id: string) => !/\/(packages\/(shared|ui)\/src|decimal\.js)\//.test(id),
      },
      output: {
        // T-4219 D4: the framework libraries every screen needs load as one long-cacheable chunk;
        // everything else is split by route in app/router/router.tsx.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?(react|react-dom|scheduler|react-router|react-router-dom|@remix-run\/router|@tanstack\/(react-query|query-core)|i18next|react-i18next)\//.test(id)) {
            return 'vendor';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5175,
  },
});
