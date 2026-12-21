// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  adminRoleScopeStore,
  createTestUser,
  generateTestApiToken,
  generateTestToken,
  loadTestConfig,
} from './helpers';
import { logRouteRequest } from '../route-coverage/route-log';
import { ADMIN_SYSTEM_SCOPES, type UserDBO } from '@curvenote/scms-server';
import { SystemRole, SiteRole } from '@curvenote/scms-db';
import {
  loadSuite,
  needsUserAuth,
  resolveHeaders,
  suiteFiles,
  suiteMachineFixtures,
  type TestCase,
  type TestFile,
  type TestGroup,
} from '../matrix/suites';
import {
  API_TOKEN_PLACEHOLDER,
  assertJobTokenProfiles,
  placeholdersInSuites,
  resolvePlaceholders,
} from '../matrix/placeholders';
import {
  cleanupMachineFixtures,
  machinePlaceholderValues,
  machineTokenProfiles,
  machineValuesForRow,
  seedMachineFixtures,
  type MachineFixture,
} from './machinePrincipals';
import { withoutAdminScopes } from '../matrix/adminScopesWithout';
import { enforceRun, expectedOutcome } from '../matrix/enforced';

const PORT = '3032';

// ============================================================================
// App Config Validation Test - Runs FIRST to catch config errors early
// ============================================================================
describe('🔧 App Config Validation', () => {
  test('should load app config successfully for test environment', async () => {
    const environmentOverride =
      process.env.NODE_ENV !== 'production' ? process.env.NODE_ENV : undefined;

    try {
      console.log('\n📋 Validating app config...');
      console.log(`   Environment: ${environmentOverride ?? 'production'}`);
      console.log(`   NODE_ENV: ${process.env.NODE_ENV}`);
      console.log(`   APP_CONFIG_ENV: ${process.env.APP_CONFIG_ENV ?? 'not set'}`);

      const config = await loadTestConfig(environmentOverride);

      // Validate that config loaded successfully
      expect(config).toBeDefined();
      expect(config.fullConfig).toBeDefined();

      console.log('✅ App config loaded successfully');
      const fullConfig = config.fullConfig as Record<string, unknown>;
      if (fullConfig && typeof fullConfig === 'object') {
        console.log(`   Config keys: ${Object.keys(fullConfig).join(', ')}`);
      }

      // Check for common required config sections
      if (fullConfig.api) {
        console.log('   ✓ API config present');
      }
      if (fullConfig.app) {
        console.log('   ✓ App config present');
      }
      if (fullConfig.auth) {
        console.log('   ✓ Auth config present');
      }
    } catch (error) {
      console.error('\n❌ FAILED TO LOAD APP CONFIG');
      console.error('='.repeat(80));

      if (error instanceof Error) {
        console.error(`Error Type: ${error.constructor.name}`);
        console.error(`Error Message: ${error.message}`);

        // Try to extract more details if available
        if ('stack' in error && error.stack) {
          console.error('\nStack Trace:');
          console.error(error.stack);
        }

        // Check for common config loading issues
        if (error.message.includes('schema') || error.message.includes('validation')) {
          console.error('\n💡 This appears to be a schema validation error.');
          console.error('   Check your .app-config.test.yml and .app-config.schema.yml files.');
        }

        if (error.message.includes('file') || error.message.includes('not found')) {
          console.error('\n💡 This appears to be a missing file error.');
          console.error('   Ensure .app-config.test.yml exists and is properly formatted.');
        }

        if (error.message.includes('environment')) {
          console.error('\n💡 This appears to be an environment configuration error.');
          console.error('   Check that NODE_ENV and APP_CONFIG_ENV are set correctly.');
        }
      } else {
        console.error('Unknown error:', error);
      }

      console.error('='.repeat(80));
      console.error(
        '\n🚨 TEST SUITE HALTED: App config must load successfully before tests can run.\n',
      );

      // Re-throw to fail the test
      throw error;
    }
  });
});

// NOTE: These tests intentionally trigger HTTP errors (401, 403, 404, 405) to verify
// that the application correctly handles unauthorized access, missing resources, and
// invalid requests. These errors are EXPECTED and indicate the application is working
// correctly by rejecting invalid requests.

// Parse environment variables for test selection
function parseTestConfig() {
  const filesEnv = process.env.TEST_FILES;
  const onlyEnv = process.env.TEST_ONLY;

  return {
    files: filesEnv ? filesEnv.split(',') : undefined,
    only: onlyEnv || undefined,
  };
}

const testConfig = parseTestConfig();

// Log configuration
if (testConfig.files) {
  console.log(`🎯 Running specific test files: ${testConfig.files.join(', ')}`);
}
if (testConfig.only) {
  console.log(`🎯 Running specific test group: ${testConfig.only}`);
}

// Configuration for test selection
const TEST_CONFIG: {
  filterFiles: boolean;
  filesToRun: string[];
  only: string;
} = {
  // Set to true to only run tests from specific files
  // If TEST_FILES env var is set, use filtering; otherwise run all
  filterFiles: !!testConfig.files,
  // List of test files to run (without .yml extension)
  // Environment variables take precedence, then fallback to default
  filesToRun: testConfig.files || [
    'api.anon',
    'app.anon',
    'api.auth',
    'app.auth',
    'app.admin',
    'app.platform-admin',
    'app.pending',
    'app.disabled',
    'sites.user.no-role',
    'sites.user.site-admin',
  ],
  // Set to a test title to only run that specific test
  only: testConfig.only || '',
};

// Suites live with the code they test: core SCMS here, and each extension (ee/sites and every
// package under extensions) in its own `tests/e2e/suites`. They all run in this one
// sweep, against one server and test database, with the same personas (tests/matrix/suites.ts).
const files = suiteFiles({ only: TEST_CONFIG.filterFiles ? TEST_CONFIG.filesToRun : undefined });

// A suite that names its extension runs only when the test config enables that extension.
const testAppConfig = (await loadTestConfig(
  process.env.NODE_ENV !== 'production' ? process.env.NODE_ENV : undefined,
)) as { fullConfig: { app?: { extensions?: Record<string, { enabled?: boolean } | undefined> } } };
// The test config's api.authzEnforce (bypass unless SCMS_TEST_AUTHZ_ENFORCE=scopes). A
// row's `enforced` expectations apply only in the enforced run.
const run = enforceRun(testAppConfig.fullConfig as { api?: { authzEnforce?: unknown } });
if (run !== 'bypass')
  console.log(`🔐 api.authzEnforce: ${run} (rows read their enforced expectations)`);
function extensionEnabled(id: string): boolean {
  const ext = testAppConfig.fullConfig.app?.extensions?.[id];
  return !!ext && ext.enabled !== false;
}

// Helper function to format error message
function formatError(
  title: string,
  url: string,
  method: string,
  expectedStatus: number,
  actualStatus: number,
  expectedLocation: string | undefined,
  actualLocation: string | null,
  responseBody: string,
  responseHeaders: Headers,
  validationError?: string,
) {
  const contentType = responseHeaders.get('content-type');
  const isJson = contentType?.includes('application/json');

  let bodyToShow: string;
  if (isJson) {
    try {
      // Try to parse and pretty print JSON
      const parsed = JSON.parse(responseBody);
      bodyToShow = JSON.stringify(parsed, null, 2);
    } catch {
      // If JSON parsing fails, show raw body
      bodyToShow = responseBody;
    }
  } else if (contentType?.includes('text/')) {
    // For text responses, show as is
    bodyToShow = responseBody;
  } else {
    bodyToShow = `[Response body of type ${contentType} - not shown]`;
  }

  const locationInfo = expectedLocation
    ? `\nExpected Location: ${expectedLocation}\nActual Location: ${actualLocation ?? 'none'}`
    : '';

  const headers = Array.from(responseHeaders.entries())
    .map(([key, value]) => `  ${key}: ${value}`)
    .join('\n');

  const validationInfo = validationError ? `\n\nValidation Errors:\n${validationError}` : '';

  return `
Test: ${title}
Request: ${method} ${url}
Expected Status: ${expectedStatus}
Actual Status: ${actualStatus}${locationInfo}

Response Headers:
${headers}

Response Body:
${actualStatus !== 200 ? bodyToShow : '<response-omitted>'}${validationInfo}
`;
}

const casesList = files
  .map(loadSuite)
  .map(({ filename, data: tests }) => {
    tests.title = `${filename} - ${tests.title ?? 'Tests'}`;
    return tests;
  })
  .filter((tests) => {
    if (!tests.extension || extensionEnabled(tests.extension)) return true;
    console.log(
      `⏭️  ${tests.title}: extension "${tests.extension}" is not enabled in the test config`,
    );
    return false;
  });

// Machine principals: every job, cron and legacy token and queue stamp the loaded suites
// name, and the jobs their urls name. A ${JOB_TOKEN:<TYPE>} for a type with no token profile fails
// here, when the suites load. The jobs are seeded and the tokens minted once, before any test, and
// removed after the last one; headers and urls are resolved when each test runs, and the tokens
// whose meaning depends on the time (machineTokens.ts, isMintedWhenUsed) are minted again then.
const machinePlaceholders = placeholdersInSuites(casesList.map((data) => ({ data })));
assertJobTokenProfiles(machinePlaceholders, new Set(machineTokenProfiles().keys()));
let machineValues: ReadonlyMap<string, string> = new Map();
const machineFixtures = new Map<string, MachineFixture>();
if (machinePlaceholders.length > 0) {
  beforeAll(async () => {
    // What each suite says its job types name (the states a job names)
    await seedMachineFixtures(
      machinePlaceholders,
      machineFixtures,
      suiteMachineFixtures(casesList),
    );
    machineValues = await machinePlaceholderValues(machinePlaceholders, machineFixtures);
  }, 60_000);
  afterAll(() => cleanupMachineFixtures(machineFixtures), 60_000);
}

// Helper function to validate response structure
function validateResponseStructure(response: any, expected: Record<string, any>) {
  const validationErrors: string[] = [];

  // Handle exact value assertions first
  if (expected.exact) {
    for (const [key, expectedValue] of Object.entries(expected.exact)) {
      try {
        expect(response[key]).toBe(expectedValue);
      } catch {
        validationErrors.push(`Expected ${key} to be ${expectedValue}, but got ${response[key]}`);
      }
    }
    // Remove exact from expected to avoid double validation
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { exact: _exact, ...restExpected } = expected;
    expected = restExpected;
  }

  for (const [key, expectedType] of Object.entries(expected)) {
    try {
      // Check if the field exists
      expect(response).toHaveProperty(key);

      // Handle union types (e.g., "string | null")
      if (typeof expectedType === 'string' && expectedType.includes('|')) {
        const types = expectedType.split('|').map((t) => t.trim());
        const value = response[key];
        const isValidType = types.some((type) => {
          if (type === 'string') return typeof value === 'string';
          if (type === 'number') return typeof value === 'number';
          if (type === 'boolean') return typeof value === 'boolean';
          if (type === 'null') return value === null;
          if (type === 'array') return Array.isArray(value);
          if (type === 'object') return typeof value === 'object' && value !== null;
          return false;
        });
        if (!isValidType) {
          validationErrors.push(
            `Expected ${key} to be one of [${types.join(', ')}], but got ${typeof value}`,
          );
        }
      } else if (expectedType === 'array') {
        if (!Array.isArray(response[key])) {
          validationErrors.push(`Expected ${key} to be an array, but got ${typeof response[key]}`);
        }
      } else if (expectedType === 'object') {
        if (typeof response[key] !== 'object' || response[key] === null) {
          validationErrors.push(`Expected ${key} to be an object, but got ${typeof response[key]}`);
        }
      } else {
        if (typeof response[key] !== expectedType) {
          validationErrors.push(
            `Expected ${key} to be of type ${expectedType}, but got ${typeof response[key]}`,
          );
        }
      }
    } catch (error) {
      validationErrors.push(
        `Field ${key} validation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (validationErrors.length > 0) {
    const errorMessage = [
      'Response validation failed:',
      '',
      'Expected Response Structure:',
      JSON.stringify(expected, null, 2),
      '',
      'Actual Response:',
      JSON.stringify(response, null, 2),
      '',
      'Validation Errors:',
      ...validationErrors.map((error) => `  - ${error}`),
    ].join('\n');
    throw new Error(errorMessage);
  }
}

/** The intent a row's form sends (the first, when it sends several values). */
function formIntent(form: TestCase['form']): string | undefined {
  const intent = form?.intent;
  if (intent === undefined) return undefined;
  return String(Array.isArray(intent) ? intent[0] : intent);
}

/**
 * A row's form as a urlencoded body, as a browser form or fetcher sends it: a list sends its key
 * once per value (what an action reads with formData.getAll).
 */
function formBody(form: NonNullable<TestCase['form']>, resolve: (value: string) => string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(form)) {
    for (const item of Array.isArray(value) ? value : [value])
      params.append(key, resolve(String(item)));
  }
  return params.toString();
}

/**
 * A row's request, sent as a page would send it. A `fetcher` row goes to the route's single-fetch
 * URL (`/path.data`), as a fetcher or a client navigation does: the action runs alone, so the
 * status is the action's own. A document POST also runs the page's loaders, and a loader that
 * redirects or 404s replaces the action's status. A single-fetch redirect (202, its target in the
 * body) reads as the 302 the page would follow, so rows expect the same either way.
 */
async function sendRow(url: string, fetcher: boolean | undefined, init: RequestInit) {
  const target = fetcher ? dataUrl(url) : url;
  const resp = await fetch(`http://localhost:${PORT}/${target}`, init);
  const body = await resp.text();
  let status = resp.status;
  let location = resp.headers.get('location');
  if (fetcher && status === 202) {
    const redirect = /"redirect","([^"]*)"/.exec(body);
    const code = /"status",(\d{3})/.exec(body);
    if (redirect) {
      location = redirect[1];
      status = code ? Number(code[1]) : 302;
    }
  }
  return { status, location, body, headers: resp.headers, url: resp.url };
}

/** The single-fetch URL of a route URL (no leading slash): `a/b?x` is `a/b.data?x`, `/` is `_root.data`. */
function dataUrl(url: string): string {
  const [path, query] = url.split(/\?(.*)/s, 2);
  const trimmed = path.replace(/\/+$/, '');
  const data = `${trimmed === '' ? '_root' : trimmed}.data`;
  return query !== undefined ? `${data}?${query}` : data;
}

// Helper function to run test cases
function runTestCases(tests: TestFile[]) {
  for (const {
    title,
    cases,
    url: fileUrl,
    method: fileMethod,
    status: fileStatus,
    system_role,
    site_roles,
    roles,
    headers: fileHeaders,
  } of tests) {
    // Filter cases based on criteria
    const casesToUse = cases.filter(
      (c) =>
        // Skip if test is marked to skip
        !c.skip &&
        // Skip if we're looking for a specific test and this isn't it
        (!TEST_CONFIG.only || c.title === TEST_CONFIG.only) &&
        // If any test has only=true, only run those tests
        (!cases.some((tc) => tc.only) || c.only),
    );

    const skippedCases = cases.filter(
      (c) =>
        c.skip ||
        (TEST_CONFIG.only && c.title !== TEST_CONFIG.only) ||
        (cases.some((tc) => tc.only) && !c.only),
    );

    if (casesToUse.length === 0) continue;

    // Register describe block synchronously (no async)
    describe(`${title} (as ${system_role ?? 'ANON'})`, () => {
      const titleFn = (c: TestCase | TestGroup) => c.title ?? c.url ?? fileUrl ?? '';
      if (skippedCases.length > 0) {
        test.skip.each(skippedCases.map((c): [string, TestCase | TestGroup] => [titleFn(c), c]))(
          '%s',
          () => {},
        );
      }

      // Store test user and token for use in tests
      let testUser: UserDBO | undefined;
      let testToken: string | undefined;
      let testApiToken: string | undefined;

      // A test user only for a user placeholder (${TOKEN} and friends), never a machine one
      const needsAuth = needsUserAuth({ title, headers: fileHeaders, cases: casesToUse });
      // An API token (and its UserToken row) only for a suite that sends ${API_TOKEN}
      const needsApiToken = JSON.stringify({ fileHeaders, casesToUse }).includes(
        API_TOKEN_PLACEHOLDER,
      );

      // Use beforeAll for async setup (runs before tests execute)
      if (needsAuth) {
        beforeAll(async () => {
          console.log('Creating test user for authentication...');
          // Determine user options based on test file
          const isPendingTest = title.includes('Pending');
          const isDisabledTest = title.includes('Disabled');

          const userOptions: any = {
            pending: isPendingTest,
            disabled: isDisabledTest,
          };

          // Add site roles from YAML configuration
          if (site_roles && site_roles.length > 0) {
            userOptions.siteRoles = site_roles.map((sr) => ({
              siteName: sr.name,
              role: SiteRole[sr.role as keyof typeof SiteRole],
            }));
          }

          testUser = await createTestUser(system_role ?? SystemRole.USER, {
            ...userOptions,
            roles,
          });
          console.log('Test user created:', testUser?.id);
          testToken = await generateTestToken(testUser);
          console.log('Test token generated:', testToken ? 'YES' : 'NO');
          if (needsApiToken) testApiToken = await generateTestApiToken(testUser);
        });
      }

      // Process each case or group
      for (const testCase of casesToUse) {
        if ('cases' in testCase) {
          // This is a group
          const group = testCase;
          // If group has only=true, run all its cases regardless of their only flag
          const groupCases = group.cases
            ? group.cases.filter(
                (c) =>
                  !c.skip &&
                  (!TEST_CONFIG.only || c.title === TEST_CONFIG.only) &&
                  (!group.only || true), // If group has only=true, run all cases
              )
            : [];

          // Listed as skipped in the results, so the sweep still shows the endpoint
          const skippedGroupCases = (group.cases ?? []).filter((c) => c.skip);

          if (groupCases.length === 0 && skippedGroupCases.length === 0) continue;

          describe(group.title, () => {
            // The ADMIN row without these system: scopes while this group runs, then put
            // back exactly (or deleted, when there was none)
            const without = group.admin_scopes_without ?? [];
            if (without.length > 0) {
              let restore: (() => Promise<void>) | undefined;
              beforeAll(async () => {
                restore = await withoutAdminScopes(
                  adminRoleScopeStore,
                  without,
                  ADMIN_SYSTEM_SCOPES,
                );
              });
              afterAll(async () => {
                await restore?.();
              });
            }

            if (skippedGroupCases.length > 0) {
              test.skip.each(skippedGroupCases.map((c): [string, TestCase] => [titleFn(c), c]))(
                '%s',
                () => {},
              );
            }

            test.each(groupCases.map((c): [string, TestCase] => [titleFn(c), c]))(
              '%s',
              async (testTitle, testCase) => {
                const {
                  url: caseUrl,
                  method: caseMethod,
                  followRedirects,
                  body,
                  form,
                  response,
                  responseContains,
                  headers,
                } = testCase;
                let url = caseUrl ?? group.url ?? fileUrl;
                const method = caseMethod ?? group.method ?? fileMethod ?? 'GET';
                const { status, location } = expectedOutcome(testCase, run, fileStatus);
                if (!url || !method || !status) {
                  const missing = [
                    url ? '' : 'url',
                    method ? '' : 'method',
                    status ? '' : 'status',
                  ].filter((m) => m !== '');
                  throw Error(`Test case "${testTitle}" does not define ${missing.join(', ')}`);
                }
                // Headers in order of precedence: case > group > file
                const rowHeaders = { ...fileHeaders, ...group.headers, ...headers };
                // Tokens are minted again as the row runs: a late suite gets what an early one
                // does, however long the sweep has taken
                const rowValues = await machineValuesForRow(
                  [
                    url,
                    body ? JSON.stringify(body) : undefined,
                    form ? JSON.stringify(form) : undefined,
                    ...Object.values(rowHeaders),
                  ],
                  machinePlaceholders,
                  machineValues,
                  machineFixtures,
                );
                url = resolvePlaceholders(url, rowValues);
                if (url.startsWith('/')) url = url.slice(1);
                // Machine placeholders may name ids in the body or form too (such as cdn and
                // cdnKey); a form is posted as an app route action reads it
                const requestBody = form
                  ? formBody(form, (value) => resolvePlaceholders(value, rowValues))
                  : body
                    ? resolvePlaceholders(JSON.stringify(body), rowValues)
                    : undefined;

                const processedHeaders = resolveHeaders(
                  rowHeaders,
                  testToken,
                  rowValues,
                  testApiToken,
                );

                if (form) processedHeaders['Content-Type'] = 'application/x-www-form-urlencoded';

                const resp = await sendRow(url, testCase.fetcher ?? group.fetcher, {
                  method,
                  body: requestBody,
                  headers: processedHeaders,
                  redirect: followRedirects ? 'follow' : 'manual',
                });
                const responseBody = resp.body;
                const actualLocation = resp.location;
                // Logged with the response, so coverage can tell a refused request from one that ran
                logRouteRequest({
                  source: 'persona',
                  method,
                  url: `/${url}`,
                  intent: formIntent(form) ?? body?.intent,
                  status: resp.status,
                  location: actualLocation ?? undefined,
                });

                try {
                  expect(resp.status).toEqual(status);

                  // For 302 responses, check the location header if specified
                  if (status === 302 && location) {
                    expect(actualLocation).toEqual(location);
                  }

                  // Validate response structure if specified
                  if (response) {
                    const contentType = resp.headers.get('content-type');
                    if (contentType?.includes('application/json')) {
                      const responseData = JSON.parse(responseBody);
                      validateResponseStructure(responseData, response);
                    }
                  }
                  if (responseContains) {
                    expect(responseBody).toContain(responseContains);
                  }
                } catch (error) {
                  // If it's already a formatted error, just rethrow it
                  if (
                    error instanceof Error &&
                    error.message.includes('Response validation failed:')
                  ) {
                    throw error;
                  }
                  // Otherwise format it as a general error
                  throw new Error(
                    formatError(
                      testTitle,
                      url,
                      method,
                      status,
                      resp.status,
                      location,
                      followRedirects ? resp.url : actualLocation,
                      responseBody,
                      resp.headers,
                    ),
                  );
                }
              },
            );
          });
        } else {
          // This is a regular test case
          test(titleFn(testCase), async () => {
            const {
              url: caseUrl,
              method: caseMethod,
              followRedirects,
              body,
              form,
              response,
              responseContains,
              headers,
            } = testCase;

            let url = caseUrl ?? fileUrl;
            const method = caseMethod ?? fileMethod ?? 'GET';
            const { status, location } = expectedOutcome(testCase, run, fileStatus);
            if (!url || !method || !status) {
              const missing = [
                url ? '' : 'url',
                method ? '' : 'method',
                status ? '' : 'status',
              ].filter((m) => m !== '');
              throw Error(`Test case "${testCase.title}" does not define ${missing.join(', ')}`);
            }
            // Headers in order of precedence: case > file
            const rowHeaders = { ...fileHeaders, ...headers };
            // Tokens are minted again as the row runs
            const rowValues = await machineValuesForRow(
              [
                url,
                body ? JSON.stringify(body) : undefined,
                form ? JSON.stringify(form) : undefined,
                ...Object.values(rowHeaders),
              ],
              machinePlaceholders,
              machineValues,
              machineFixtures,
            );
            url = resolvePlaceholders(url, rowValues);
            if (url.startsWith('/')) url = url.slice(1);
            // Machine placeholders may name ids in the body or form too (such as cdn and
            // cdnKey); a form is posted as an app route action reads it
            const requestBody = form
              ? formBody(form, (value) => resolvePlaceholders(value, rowValues))
              : body
                ? resolvePlaceholders(JSON.stringify(body), rowValues)
                : undefined;

            const processedHeaders = resolveHeaders(rowHeaders, testToken, rowValues, testApiToken);

            if (form) processedHeaders['Content-Type'] = 'application/x-www-form-urlencoded';

            const resp = await sendRow(url, testCase.fetcher, {
              method,
              body: requestBody,
              headers: processedHeaders,
              redirect: followRedirects ? 'follow' : 'manual',
            });
            const responseBody = resp.body;
            const actualLocation = resp.location;
            // Logged with the response, so coverage can tell a refused request from one that ran
            logRouteRequest({
              source: 'persona',
              method,
              url: `/${url}`,
              intent: formIntent(form) ?? body?.intent,
              status: resp.status,
              location: actualLocation ?? undefined,
            });

            try {
              expect(resp.status).toEqual(status);

              // For 302 responses, check the location header if specified
              if (status === 302 && location) {
                expect(actualLocation).toEqual(location);
              }

              // Validate response structure if specified
              if (response) {
                const contentType = resp.headers.get('content-type');
                if (contentType?.includes('application/json')) {
                  const responseData = JSON.parse(responseBody);
                  validateResponseStructure(responseData, response);
                }
              }
              if (responseContains) {
                expect(responseBody).toContain(responseContains);
              }
            } catch (error) {
              // If it's already a formatted error, just rethrow it
              if (error instanceof Error && error.message.includes('Response validation failed:')) {
                throw error;
              }
              // Otherwise format it as a general error
              throw new Error(
                formatError(
                  testCase.title ?? '',
                  url,
                  method,
                  status,
                  resp.status,
                  location,
                  followRedirects ? resp.url : actualLocation,
                  responseBody,
                  resp.headers,
                ),
              );
            }
          });
        }
      }
    });
  }
}

// Run all test files - call at top level so tests register during discovery
runTestCases(casesList);
