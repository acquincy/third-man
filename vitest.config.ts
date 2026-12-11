import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only the app's own tests and the data scripts'; the vendored unslop skill has its own node:test suite.
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
});
