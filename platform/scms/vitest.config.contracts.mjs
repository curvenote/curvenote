import { defineConfig } from 'vitest/config';

/**
 * Contract specs: a worker's real client against the real route handlers with a real
 * signed token. Like the e2e specs they need Postgres and the test server, which the CI global
 * setup resets and starts. `bun run test:e2e:contracts`; `E2E · scms` runs them after the e2e
 * specs, which leave them out.
 *
 * Core contracts live here; an extension's live in its own package's `tests/e2e/contracts`, found by the glob below and run against the same server, as the persona sweep runs
 * each extension's suites.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: './vitest.setup.ci.mjs',
    dir: '../..',
    include: [
      'platform/scms/tests/e2e/contracts/**/*.contract.spec.ts',
      'extensions/*/packages/*/tests/e2e/contracts/**/*.contract.spec.ts',
    ],
    exclude: ['**/node_modules/**', '**/_build/**'],
    testTimeout: 20000,
  },
});
