import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ isSsrBuild }) => ({
  // The repo-root .env holds the URLs for every app.
  envDir: at('../..'),
  plugins: [react()],
  resolve: {
    alias: {
      // One brand file names the product everywhere. The API's seed reads the same folder (seed-brands.ts), so a rename
      // or a new palette is one edit there and this site follows on its next build.
      '@brands': at('../web/src/app/theme/brands'),
      '@brand-assets': at('../web/public/brands/default'),
    },
  },
  esbuild: { legalComments: 'eof' },
  ssr: { noExternal: true },
  build: {
    target: 'es2022',
    copyPublicDir: !isSsrBuild,
    rollupOptions: {
      treeshake: { moduleSideEffects: (id: string) => !/\/(packages\/shared\/src|decimal\.js)\//.test(id) },
    },
  },
  server: { port: 5177 },
}));
