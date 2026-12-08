import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only the app's own tests; the vendored unslop skill has its own node:test suite.
    include: ['src/**/*.test.ts'],
  },
});
