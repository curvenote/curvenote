/**
 * The persona sweep's suites (tests/e2e/e2e.spec.ts): where they live, how a file is read, and
 * how a row's headers are resolved. No server and no database, so tests/matrix/suites.test.ts
 * loads every suite offline with exactly what the sweep uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import type { SystemRole } from '@curvenote/scms-db';
import {
  API_TOKEN_PLACEHOLDER,
  USER_PLACEHOLDERS,
  hasUserPlaceholder,
  resolvePlaceholders,
} from './placeholders';

export type TestCase = {
  title?: string;
  skip?: boolean;
  only?: boolean;
  url?: string;
  method?: string;
  status?: number;
  location?: string;
  followRedirects?: boolean;
  body?: Record<string, any>;
  /**
   * Sent as a urlencoded form, as a browser form or fetcher would; use it for an action's intent.
   * A list sends its key once per value, for a field the action reads with `getAll`.
   */
  form?: Record<string, string | number | boolean | (string | number | boolean)[]>;
  response?: Record<string, any>;
  responseContains?: string;
  headers?: Record<string, string>;
  /**
   * Send the row to the route's single-fetch URL (`/path.data`), as a fetcher does, so an action's
   * own status comes back rather than the status of the page's loaders that run after a document
   * POST. A redirect reads as a 302 with its location, as for a document request.
   */
  fetcher?: boolean;
  /**
   * What the row expects when every `api.authzEnforce` helper is `scopes` (the enforced
   * sweep, SCMS_TEST_AUTHZ_ENFORCE=scopes); the default run reads only `status` and `location`.
   */
  enforced?: { status: number; location?: string };
};

export type TestGroup = {
  title: string;
  skip?: boolean;
  only?: boolean;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  /** Every row in the group is sent as a fetcher would (TestCase.fetcher), unless it says otherwise. */
  fetcher?: boolean;
  /** The ADMIN row loses these system: scopes while the group runs (adminScopesWithout.ts). */
  admin_scopes_without?: string[];
  cases: TestCase[];
};

/** What the seeded jobs of one type name beyond their rows. */
export type MachineFixtureOptions = {
  /** The submission states the type's jobs name: what its token profile reads as `states`. */
  states?: string[];
};

export type TestFile = {
  title: string;
  /**
   * Per job type the suite names, what its seeded jobs name beyond their rows (the persona sweep
   * seeds each type once, so every suite that names a type must agree).
   */
  machine_fixtures?: Record<string, MachineFixtureOptions>;
  /** The extension whose routes the suite tests; the suite runs only when it is enabled. */
  extension?: string;
  url?: string;
  method?: string;
  status?: number;
  system_role?: SystemRole;
  site_roles?: { name: string; role: string }[];
  roles?: string[]; // Array of role names to assign to the user
  headers?: Record<string, string>;
  cases: (TestCase | TestGroup)[];
};

export type LoadedSuite = { filename: string; file: string; data: TestFile };

/** The repository root: this file is in platform/scms/tests/matrix/. */
export const CURVENOTE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..',
);

/**
 * Suites live with the code they test: core SCMS first, then ee/sites and every package under
 * extensions, each in its own `tests/e2e/suites`. Missing directories (a submodule that
 * is not checked out) are skipped.
 */
export function suiteDirs(root: string = CURVENOTE_ROOT): string[] {
  const dirs = [
    path.join(root, 'platform/scms/tests/e2e/suites'),
    path.join(root, 'ee/sites/tests/e2e/suites'),
  ];
  const extensionsRoot = path.join(root, 'extensions');
  for (const ext of fs.existsSync(extensionsRoot) ? fs.readdirSync(extensionsRoot) : []) {
    const packagesDir = path.join(extensionsRoot, ext, 'packages');
    if (!fs.existsSync(packagesDir)) continue;
    for (const pkg of fs.readdirSync(packagesDir)) {
      dirs.push(path.join(packagesDir, pkg, 'tests/e2e/suites'));
    }
  }
  return dirs.filter((dir) => fs.existsSync(dir));
}

/** Every suite file, or only those named in `only` (file names without `.yml`, as TEST_FILES). */
export function suiteFiles(opts: { only?: string[]; root?: string } = {}): string[] {
  return suiteDirs(opts.root).flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.yml'))
      .filter((file) => !opts.only || opts.only.includes(file.replace(/\.yml$/, '')))
      .map((file) => path.join(dir, file)),
  );
}

export function loadSuite(file: string): LoadedSuite {
  const data = load(fs.readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${file} is not a suite (expected a mapping with cases)`);
  }
  return { filename: path.basename(file, '.yml'), file, data: data as TestFile };
}

export function isGroup(c: TestCase | TestGroup): c is TestGroup {
  return 'cases' in c;
}

export type SuiteRow = {
  title: string;
  url?: string;
  method: string;
  status?: number;
  headers: Record<string, string>;
  body?: Record<string, any>;
};

/** Every row the sweep would send (skipped ones left out), with url, method, status and headers inherited as it does. */
export function suiteRows(suite: TestFile): SuiteRow[] {
  const rows: SuiteRow[] = [];
  for (const c of suite.cases.filter((tc) => !tc.skip)) {
    const group = isGroup(c) ? c : undefined;
    const cases = group ? (group.cases ?? []).filter((tc) => !tc.skip) : [c as TestCase];
    for (const tc of cases) {
      rows.push({
        title: [group?.title, tc.title ?? tc.url].filter(Boolean).join(' › '),
        url: tc.url ?? group?.url ?? suite.url,
        method: tc.method ?? group?.method ?? suite.method ?? 'GET',
        status: tc.status ?? suite.status,
        headers: { ...suite.headers, ...group?.headers, ...tc.headers },
        body: tc.body,
      });
    }
  }
  return rows;
}

/** True when an Authorization header in the suite (file, group or case) names a user placeholder. */
export function needsUserAuth(suite: TestFile): boolean {
  const auth = (headers?: Record<string, string>) => hasUserPlaceholder(headers?.Authorization);
  return (
    auth(suite.headers) ||
    suite.cases.some((c) =>
      isGroup(c)
        ? auth(c.headers) || (c.cases ?? []).some((tc) => auth(tc.headers))
        : auth(c.headers),
    )
  );
}

/**
 * A row's headers with the user placeholders replaced by the suite user's session token, and
 * `${API_TOKEN}` by their API token (each empty when the user has none), and each machine
 * placeholder by its value. Throws on a machine placeholder with no value.
 */
export function resolveHeaders(
  headers: Record<string, string>,
  userToken: string | undefined,
  machineValues: ReadonlyMap<string, string>,
  apiToken?: string,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    let text = value.split(API_TOKEN_PLACEHOLDER).join(apiToken ?? '');
    for (const user of USER_PLACEHOLDERS) text = text.split(user).join(userToken ?? '');
    resolved[key] = resolvePlaceholders(text, machineValues);
  }
  return resolved;
}

const JOB_TYPE = /^[A-Z][A-Z0-9_]*$/;
const FIXTURE_KEYS = new Set(['states']);

/**
 * Every suite's `machine_fixtures`, merged per job type. Throws on a key that is not a job type, an
 * unknown option, states that are not a list of strings, or two suites that disagree.
 */
export function suiteMachineFixtures(
  suites: Pick<TestFile, 'machine_fixtures'>[],
): Map<string, MachineFixtureOptions> {
  const merged = new Map<string, MachineFixtureOptions>();
  for (const suite of suites) {
    for (const [jobType, options] of Object.entries(suite.machine_fixtures ?? {})) {
      if (!JOB_TYPE.test(jobType)) {
        throw new Error(`machine_fixtures: "${jobType}" is not a job type (upper case)`);
      }
      for (const key of Object.keys(options ?? {})) {
        if (!FIXTURE_KEYS.has(key)) throw new Error(`machine_fixtures.${jobType}: unknown ${key}`);
      }
      const { states } = options ?? {};
      if (
        states !== undefined &&
        !(Array.isArray(states) && states.every((x) => typeof x === 'string'))
      ) {
        throw new Error(`machine_fixtures.${jobType}.states must be a list of state names`);
      }
      const seen = merged.get(jobType);
      if (seen && JSON.stringify(seen) !== JSON.stringify({ states })) {
        throw new Error(`machine_fixtures.${jobType}: two suites name different states`);
      }
      merged.set(jobType, { states });
    }
  }
  return merged;
}
