/**
 * Coverage of the SCMS app (app/), collected only when vitest runs with `--coverage`. The unit
 * test config (vitest.config.unit.mjs) uses it.
 */
export const coverage = {
  provider: 'v8',
  reporter: ['text-summary', 'json-summary'],
  include: ['app/**/*.{ts,tsx}'],
  exclude: ['**/*.{test,spec}.{ts,tsx}', '**/*.d.ts'],
};
