import { defineConfig, devices } from '@playwright/test';

/**
 * Browser UI smoke test of the SCMS. Run it with `bun run test:ui` (tests/ui/run.sh), which
 * builds the database first and sets UI_DATABASE_URL. Files are *.pw.ts so the vitest configs,
 * which pick up every *.spec.ts and *.test.ts, never load them.
 */
const port = Number(process.env.UI_PORT ?? 3033);
const databaseUrl = process.env.UI_DATABASE_URL;
if (!databaseUrl) throw new Error('UI_DATABASE_URL is not set: run the tests with bun run test:ui');

export const baseURL = `http://localhost:${port}`;
export const BLOCKED_DOMAIN = 'blocked.example.org';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.pw.ts',
  outputDir: './results',
  forbidOnly: !!process.env.CI,
  // The dev server compiles each route on its first visit, which can outlast a timeout once.
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { outputFolder: './report', open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'sign-in', testMatch: 'sign-in.setup.pw.ts' },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['sign-in'],
      testIgnore: 'sign-in.setup.pw.ts',
    },
  ],
  webServer: {
    // The dev config on the UI database, as scripts/cli-smoke.sh runs the SCMS.
    command: 'bun run dev',
    cwd: '../..',
    url: `${baseURL}/v1/config`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    env: {
      VITE_PORT: String(port),
      DATABASE_URL: databaseUrl,
      // A made-up domain that never signs in by email, for signup-email.pw.ts.
      APP_CONFIG_EXTEND: JSON.stringify({
        api: { databaseUrl },
        auth: { email: { blockedDomains: [BLOCKED_DOMAIN] } },
      }),
    },
  },
});
