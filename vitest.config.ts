import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const lib = (path: string): string => fileURLToPath(new URL(`./projects/wisen-ngformpatch/${path}/public-api.ts`, import.meta.url));

export default defineConfig({
  cacheDir: '.vite-cache',
  resolve: {
    // Exact matches, so that the root alias does not swallow the secondary entry points.
    alias: [
      { find: /^wisen-ngformpatch$/, replacement: lib('src') },
      { find: /^wisen-ngformpatch\/(core|signals|router)$/, replacement: lib('$1') },
    ],
  },
  esbuild: { target: 'es2022' },
  test: {
    environment: 'jsdom',
    testTimeout: 30_000,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/signal-forms/**'], // needs Angular 21, see scripts/compatibility.mjs
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      include: ['projects/wisen-ngformpatch/{src,core,signals,router}/**/*.ts'],
      exclude: ['**/models.ts', '**/public-api.ts'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
