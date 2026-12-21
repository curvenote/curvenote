/* eslint-disable import/no-extraneous-dependencies */
/**
 * The persona sweep's suites, loaded offline with the sweep's own loader. The sweep
 * itself needs the test server and Postgres and runs in `E2E · scms`; this checks every suite file
 * parses, every row it would send is complete, and every machine placeholder is one the sweep can
 * seed and mint.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { getTokenProfiles, registerExtensionJobs } from '@curvenote/scms-server';
import { extensions } from '../../app/extensions/server';
import {
  assertJobTokenProfiles,
  parseMachinePlaceholders,
  placeholdersInSuites,
} from './placeholders';
import {
  CURVENOTE_ROOT,
  loadSuite,
  needsUserAuth,
  resolveHeaders,
  suiteDirs,
  suiteFiles,
  suiteMachineFixtures,
  suiteRows,
  type TestFile,
} from './suites';
import { expand } from '../guards/routeSources';

const SCMS_DIR = path.join(CURVENOTE_ROOT, 'platform/scms');
const CORE_SUITES = path.join(SCMS_DIR, 'tests/e2e/suites');

/** The core machine principal suites. */
const CORE_MACHINE_SUITES = [
  path.join(CORE_SUITES, 'api.machine.job-token.yml'),
  path.join(CORE_SUITES, 'api.machine.legacy-handshake.yml'),
  path.join(CORE_SUITES, 'api.machine.cron-token.yml'),
  path.join(CORE_SUITES, 'api.machine.queue-stamp.yml'),
  path.join(CORE_SUITES, 'app.machine.yml'),
  path.join(CORE_SUITES, 'api.machine.exchange.yml'),
];

/** Extension suite directories on disk, found by scanning (an absent submodule has none). */
const EXTENSION_SUITE_DIRS = expand('extensions/*/packages/*/tests/e2e/suites')
  .map((rel) => path.join(CURVENOTE_ROOT, rel))
  .filter((dir) => existsSync(dir));

const files = suiteFiles();
const suites = files.map(loadSuite);
const inExtension = (file: string) => EXTENSION_SUITE_DIRS.some((dir) => file.startsWith(dir));

/**
 * The machine principal suites: every suite named `<area>.machine` or `<area>.machine.<case>`,
 * core and extension alike. `test:e2e:api:machine` runs exactly these.
 */
const MACHINE_SUITES = files.filter((file) =>
  /(^|\.)machine(\.|$)/.test(path.basename(file, '.yml')),
);

describe('suite discovery', () => {
  test('finds the core, sites and every extension suite directory on disk', () => {
    const dirs = suiteDirs();
    expect(dirs[0]).toBe(CORE_SUITES);
    expect(dirs).toContain(path.join(CURVENOTE_ROOT, 'ee/sites/tests/e2e/suites'));
    for (const dir of EXTENSION_SUITE_DIRS) expect(dirs).toContain(dir);
  });

  test('TEST_FILES picks suites by file name without .yml', () => {
    const extensionSuite = path.basename(files.find((f) => f.includes('/ee/sites/'))!, '.yml');
    expect(suiteFiles({ only: ['api.anon', extensionSuite] }).map((f) => path.basename(f))).toEqual(
      ['api.anon.yml', `${extensionSuite}.yml`],
    );
  });

  test('the machine principal suites exist', () => {
    for (const file of CORE_MACHINE_SUITES) expect(MACHINE_SUITES).toContain(file);
  });
});

describe.each(suites.map((suite) => [suite.filename, suite] as const))('%s', (_name, suite) => {
  test('parses as a suite with cases', () => {
    expect(suite.data).toBeTypeOf('object');
    expect(Array.isArray(suite.data.cases)).toBe(true);
    expect(suite.data.cases.length).toBeGreaterThan(0);
  });

  test('every row it runs has a url, a method and a status', () => {
    for (const row of suiteRows(suite.data)) {
      expect(row.url, `${row.title}: url`).toBeTruthy();
      expect(row.method, `${row.title}: method`).toBeTruthy();
      expect(row.status, `${row.title}: status`).toBeTypeOf('number');
    }
  });

  test('machine placeholders appear only in Authorization headers, urls and (ids only) bodies, and parse', () => {
    for (const row of suiteRows(suite.data)) {
      const { Authorization, ...otherHeaders } = row.headers;
      parseMachinePlaceholders(row.url ?? '');
      parseMachinePlaceholders(Authorization ?? '');
      expect(parseMachinePlaceholders(JSON.stringify(otherHeaders)), row.title).toEqual([]);
      // A body may name ids (a commit's cdn and cdnKey), never a token
      const inBody = parseMachinePlaceholders(JSON.stringify(row.body ?? {}));
      expect(
        inBody.filter((p) => p.kind !== 'id'),
        row.title,
      ).toEqual([]);
    }
  });
});

describe('machine placeholders across every suite', () => {
  test('every ${JOB_TOKEN:<TYPE>} names a type with a token profile', () => {
    const placeholders = placeholdersInSuites(suites);
    expect(placeholders.length).toBeGreaterThan(0);
    const profiles = getTokenProfiles(registerExtensionJobs(extensions));
    expect(() => assertJobTokenProfiles(placeholders, new Set(profiles.keys()))).not.toThrow();
  });

  test('the machine suites name no user placeholder, so the sweep creates no test user for them', () => {
    for (const file of MACHINE_SUITES) {
      expect(needsUserAuth(loadSuite(file).data), path.basename(file)).toBe(false);
    }
  });

  test('test:e2e:api:machine runs exactly the machine suites', () => {
    const template = JSON.parse(readFileSync(path.join(SCMS_DIR, 'package.template.json'), 'utf8'));
    const script: string = template.scripts['test:e2e:api:machine'];
    expect(script).toMatch(/tests\/e2e\/e2e\.spec\.ts$/);
    const named = /TEST_FILES=(\S+)/.exec(script)?.[1].split(',') ?? [];
    // A submodule's suites are named whether or not it is checked out; every other name must exist
    const onDisk = new Set(files.map((f) => path.basename(f, '.yml')));
    const core = new Set(suiteFiles({ root: CURVENOTE_ROOT }).filter((f) => !inExtension(f)));
    expect(named.filter((name) => onDisk.has(name)).sort()).toEqual(
      MACHINE_SUITES.map((f) => path.basename(f, '.yml')).sort(),
    );
    for (const name of named.filter((n) => !onDisk.has(n))) {
      expect(
        [...core].map((f) => path.basename(f, '.yml')),
        name,
      ).not.toContain(name);
      expect(name, 'only an extension suite may be absent').toMatch(/^[a-z0-9-]+\.machine\./);
    }
  });
});

/**
 * A suite may say what the seeded jobs of a type name beyond their rows (the
 * submission states a job names, which its token profile reads). The sweep seeds each type once,
 * so two suites that disagree fail when the suites load.
 */
describe('suiteMachineFixtures', () => {
  const suite = (machine_fixtures?: unknown): TestFile =>
    ({ title: 't', cases: [], machine_fixtures }) as TestFile;

  test('collects the states each suite names for a job type', () => {
    const options = suiteMachineFixtures([
      suite({ TEST_RUN_JOB: { states: ['TEST_DONE', 'TEST_FAILED'] } }),
      suite(),
      suite({ TEST_RUN_JOB: { states: ['TEST_DONE', 'TEST_FAILED'] } }),
    ]);
    expect([...options]).toEqual([['TEST_RUN_JOB', { states: ['TEST_DONE', 'TEST_FAILED'] }]]);
  });

  test('two suites that disagree, a type that is not a job type, or an unknown key throw', () => {
    expect(() =>
      suiteMachineFixtures([
        suite({ TEST_RUN_JOB: { states: ['A'] } }),
        suite({ TEST_RUN_JOB: { states: ['B'] } }),
      ]),
    ).toThrow(/TEST_RUN_JOB/);
    expect(() => suiteMachineFixtures([suite({ test_run_job: { states: ['A'] } })])).toThrow();
    expect(() => suiteMachineFixtures([suite({ TEST_RUN_JOB: { colour: 'blue' } })])).toThrow(
      /colour/,
    );
    expect(() => suiteMachineFixtures([suite({ TEST_RUN_JOB: { states: 'A' } })])).toThrow();
  });

  test('every suite on disk loads', () => {
    expect(() => suiteMachineFixtures(suites.map((s) => s.data))).not.toThrow();
  });
});

describe('needsUserAuth', () => {
  const suite = (Authorization?: string, where: 'file' | 'group' | 'case' = 'case'): TestFile => {
    const headers = Authorization ? { Authorization } : undefined;
    return {
      title: 't',
      headers: where === 'file' ? headers : undefined,
      cases: [
        {
          title: 'g',
          headers: where === 'group' ? headers : undefined,
          cases: [{ url: '/v1', status: 200, headers: where === 'case' ? headers : undefined }],
        },
      ],
    };
  };

  test('true for a user placeholder in a file, group or case header', () => {
    for (const where of ['file', 'group', 'case'] as const) {
      expect(needsUserAuth(suite('Bearer ${TOKEN}', where))).toBe(true);
      expect(needsUserAuth(suite('Bearer ${PENDING_TOKEN}', where))).toBe(true);
      expect(needsUserAuth(suite('Bearer ${DISABLED_TOKEN}', where))).toBe(true);
    }
  });

  test('false for machine placeholders and no header', () => {
    expect(needsUserAuth(suite())).toBe(false);
    expect(needsUserAuth(suite('Bearer ${JOB_TOKEN:CHECK}'))).toBe(false);
    expect(needsUserAuth(suite('Bearer ${QUEUE_STAMP:CHECK}', 'file'))).toBe(false);
    expect(needsUserAuth(suite('Bearer ${LEGACY_CRON_TOKEN:POST:/v1/loopback}', 'group'))).toBe(
      false,
    );
  });

  test('the persona suites that sign in still do', () => {
    const byName = new Map(suites.map((s) => [s.filename, s.data]));
    expect(needsUserAuth(byName.get('api.auth')!)).toBe(true);
    expect(needsUserAuth(byName.get('api.anon')!)).toBe(false);
  });
});

describe('resolveHeaders', () => {
  test('replaces user placeholders with the user token and machine ones with their values', () => {
    const machine = new Map([['${JOB_TOKEN:CHECK}', 'job-token']]);
    expect(
      resolveHeaders(
        {
          Authorization: 'Bearer ${JOB_TOKEN:CHECK}',
          'X-User': '${TOKEN} ${PENDING_TOKEN} ${DISABLED_TOKEN}',
          'Content-Type': 'application/json',
        },
        'user-token',
        machine,
      ),
    ).toEqual({
      Authorization: 'Bearer job-token',
      'X-User': 'user-token user-token user-token',
      'Content-Type': 'application/json',
    });
  });

  test('replaces ${API_TOKEN} with the API token, apart from the session token', () => {
    expect(
      resolveHeaders(
        { Authorization: 'Bearer ${API_TOKEN}', 'X-User': '${TOKEN}' },
        'session-token',
        new Map(),
        'api-token',
      ),
    ).toEqual({ Authorization: 'Bearer api-token', 'X-User': 'session-token' });
  });

  test('a user placeholder with no user token becomes empty, as before', () => {
    expect(resolveHeaders({ Authorization: 'Bearer ${TOKEN}' }, undefined, new Map())).toEqual({
      Authorization: 'Bearer ',
    });
  });

  test('an unresolved machine placeholder throws', () => {
    expect(() =>
      resolveHeaders({ Authorization: 'Bearer ${JOB_TOKEN:CHECK}' }, undefined, new Map()),
    ).toThrow(/JOB_TOKEN:CHECK/);
  });
});
