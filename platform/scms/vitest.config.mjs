import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // ...
    environment: 'node',
    globalSetup: './vitest.setup.mjs',
    include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    // The handshake flows run on their own (vitest.config.flows.mjs, test:e2e:flows)
    exclude: ['**/prisma/**', 'tests/flows/**'],
    forceReruntriggers: ['app/**/*.{ts,tsx}', 'tests/e2e/**/*.yml'],
  },
});
