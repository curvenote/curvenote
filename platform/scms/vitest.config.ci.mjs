import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // ...
    environment: 'node',
    globalSetup: './vitest.setup.ci.mjs',
    // E2E specs share one journals_test database; mutating seeded science works/submissions/jobs
    // (e.g. handshake-guard.spec.ts flipping status to PENDING, or workVersion creation) races
    // across parallel workers.
    fileParallelism: false,
    include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    // The contract specs and the handshake flows run on their own (vitest.config.contracts.mjs,
    // test:e2e:contracts; vitest.config.flows.mjs, test:e2e:flows)
    exclude: [
      '**/prisma/**',
      '**/_build/**',
      '**/node_modules/**',
      'tests/e2e/contracts/**',
      'tests/flows/**',
    ],
    forceReruntriggers: ['app/**/*.{ts,tsx}'],
    testTimeout: 10000,
  },
});
