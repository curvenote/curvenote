import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BaseSequencer } from 'vitest/node';
import { defineConfig } from 'vitest/config';
import { PROFILE_ORDER } from './tests/flows/harness/server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** `name.<profile>.flow.spec.ts` names its server profile; any other name runs on `mixed`. */
function profileOf(file) {
  const match = path.basename(file).match(/\.(\w+)\.flow\.spec\.ts$/);
  return match && PROFILE_ORDER.includes(match[1]) ? match[1] : 'mixed';
}

/** Runs the specs grouped by server profile, so each profile's server is started once. */
class ProfileSequencer extends BaseSequencer {
  async sort(files) {
    const key = (spec) => {
      const file = spec.moduleId ?? spec[1] ?? String(spec);
      return [PROFILE_ORDER.indexOf(profileOf(file)), file];
    };
    return [...files].sort((a, b) => {
      const [pa, fa] = key(a);
      const [pb, fb] = key(b);
      return pa - pb || fa.localeCompare(fb);
    });
  }
}

/**
 * The handshake flows suite (`bun run test:e2e:flows`): end-to-end flows of machine credentials
 * across the SCMS and its callers, with real components (the test server, Postgres and pgmq, the
 * queue consumer, the worker's Pub/Sub wrapper and client, the converter service), run one file at
 * a time against the server profiles in tests/flows/harness/server.mjs.
 *
 * Core flows live in tests/flows; an extension's live in its own package's `tests/e2e/flows`,
 * found by the glob below, as the contract specs are.
 */
export default defineConfig({
  resolve: {
    // The converter service imports the worker library by package name: one copy, from source
    alias: {
      '@curvenote/scms-tasks': path.resolve(here, '../../packages/scms-tasks/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    globalSetup: './vitest.setup.flows.mjs',
    dir: '../..',
    include: [
      'platform/scms/tests/flows/**/*.flow.spec.ts',
      'extensions/*/packages/*/tests/e2e/flows/**/*.flow.spec.ts',
    ],
    exclude: ['**/node_modules/**', '**/_build/**'],
    fileParallelism: false,
    sequence: { sequencer: ProfileSequencer },
    testTimeout: 60_000,
    // A spec on another profile restarts the server in its beforeAll
    hookTimeout: 300_000,
  },
});
