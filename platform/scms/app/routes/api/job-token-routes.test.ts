/* eslint-disable import/no-extraneous-dependencies */
/**
 * A scoped job token is a credential only on the route handlers that opt in, and each of them
 * checks a grant on the resource its URL names. This lists every (file, exported handler) under
 * the route roots (`routeSources.ts`) that opts in: mentions `allowJobToken` in any form but a
 * literal `: false` (`allowJobToken: true`, a variable, the shorthand `{ allowJobToken }`), or
 * calls a job token verifier that runs outside `withContext` (`renewJobTokenForRequest`,
 * `verifyJobTokenFromRequest`). The list must equal EXPECTED_OPT_INS: a new opt-in fails here
 * until it is added, so it is seen in review.
 *
 * It also reads scms-server's backend: every mention there must be one of
 * ALLOWED_BACKEND_MENTIONS, so a wrapper cannot opt its callers in unseen.
 *
 * Submodule extensions may be absent; missing directories are skipped.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import * as server from '@curvenote/scms-server';
import {
  CURVENOTE_DIR,
  expand,
  SCAN_TIMEOUT_MS,
  handlerRoots,
  readSources,
  relToCurvenote,
  sourceFiles,
} from '../../../tests/guards/routeSources';
import {
  scanTokenUsages,
  tokenUsages,
  type TokenUsage,
  type TokenUsageKind,
} from '../../../tests/guards/tokenUsage';

/**
 * Extension handlers that opt in: data, `tests/guards/job-token-opt-ins.json` (it may
 * name extension files; this source may not), each with its reason. A submodule's
 * are expected only when the submodule is checked out.
 */
type ExtensionOptIn = { file: string; handler: string; reason: string; submodule?: string };
const EXTENSION_OPT_INS: ExtensionOptIn[] = JSON.parse(
  readFileSync(
    path.join(CURVENOTE_DIR, 'platform/scms/tests/guards/job-token-opt-ins.json'),
    'utf8',
  ),
) as ExtensionOptIn[];

const CORE_OPT_INS = [
  'platform/scms/app/routes/api/v1.jobs.$jobId.tsx#action',
  'platform/scms/app/routes/api/v1.jobs.$jobId.token.tsx#action',
  // The converter's upload and work version routes
  'platform/scms/app/routes/api/v1.uploads.stage.tsx#action',
  'platform/scms/app/routes/api/v1.uploads.commit.tsx#action',
  'platform/scms/app/routes/api/v1.works.$workId.versions.$workVersionId.files.tsx#action',
  'platform/scms/app/routes/api/v1.works.$workId.versions.$workVersionId.contains.tsx#action',
  // The submission status route, decided by the token's status grant and its states
  'platform/scms/app/routes/api/v1.sites.$siteName.submissions.$submissionId.status.tsx#action',
];

const EXPECTED_OPT_INS = [
  ...CORE_OPT_INS,
  ...EXTENSION_OPT_INS.filter(
    (entry) =>
      !entry.submodule || existsSync(path.join(CURVENOTE_DIR, entry.submodule, 'package.json')),
  ).map((entry) => `${entry.file}#${entry.handler}`),
];

const BACKEND_DIR = 'packages/scms-server/src/backend';

/** Every line of scms-server's backend that may mention the opt-in or a job token verifier. */
const ALLOWED_BACKEND_MENTIONS = [
  'context.server.ts: allowJobToken?: boolean;',
  'context.server.ts: opts: { allowJobToken: boolean; extensionJobs?: JobRegistration[] },',
  "context.server.ts: if (!opts.allowJobToken) throw refuse('route_not_opted_in');",
  // withAPISubmissionContext passes the opt-in its route gives it to withContext
  'context.submission.server.ts: allowJobToken?: boolean;',
  'context.submission.server.ts: if (opts?.allowHandshake || opts?.allowJobToken) {',
  'context.submission.server.ts: allowJobToken: !!opts.allowJobToken,',
  'context.server.ts: allowJobToken: !!opts?.allowJobToken,',
  'jobTokenContext.server.ts: allowJobToken: true;',
  'jobTokenContext.server.ts: allowJobToken: true,',
  'jobTokenContext.server.ts: export async function verifyJobTokenFromRequest(',
  'jobTokenContext.server.ts: export async function renewJobTokenForRequest(',
];

const MENTION =
  /\ballowJobToken\b(\s*:\s*false\b)?|\b(?:renewJobTokenForRequest|verifyJobTokenFromRequest)\s*\(/g;
const HANDLER = /export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*=/g;

/** `file#handler` for each opt-in in `src`. */
function optInsIn(rel: string, src: string): string[] {
  const handlers = [...src.matchAll(HANDLER)].map((m) => ({
    index: m.index ?? 0,
    name: m[1] ?? m[2],
  }));
  const found: string[] = [];
  for (const m of src.matchAll(MENTION)) {
    if (m[1]) continue;
    const at = m.index ?? 0;
    const enclosing = handlers.filter((h) => h.index < at).pop();
    found.push(`${rel}#${enclosing?.name ?? '<module>'}`);
  }
  return found;
}

/** `file: trimmed line` for each line of `src` that mentions the opt-in. */
function mentionLines(rel: string, src: string): string[] {
  return src
    .split('\n')
    .filter((line) => {
      const m = new RegExp(MENTION.source).exec(line);
      return !!m && !m[1];
    })
    .map((line) => `${rel}: ${line.trim()}`);
}

describe('job token opt-ins', () => {
  // The route roots and the backend are read once, here; the tests only match their text
  let rootSources: Map<string, string>;
  let backendSources: Map<string, string>;
  beforeAll(() => {
    rootSources = readSources(
      handlerRoots().flatMap((root) => sourceFiles(path.join(CURVENOTE_DIR, root))),
    );
    backendSources = readSources(sourceFiles(path.join(CURVENOTE_DIR, BACKEND_DIR)));
  }, SCAN_TIMEOUT_MS);

  test('the matcher sees every form of the opt-in, and a verifier outside withContext', () => {
    const src = [
      'export async function loader(args) {',
      '  return withContext(args, { allowJobToken });',
      '}',
      'export async function action(args) {',
      '  await withAPIWorkerContext(args, { allowJobToken: flag });',
      '  await withContext(args, { noTokens, allowJobToken: true });',
      '  await withContext(args, { allowJobToken: false });',
      '}',
      'export const other = async (args) => renewJobTokenForRequest(args.request, id, []);',
      'export async function hook(request) {',
      '  return verifyJobTokenFromRequest (request);',
      '}',
    ].join('\n');
    expect(optInsIn('x.ts', src)).toEqual([
      'x.ts#loader',
      'x.ts#action',
      'x.ts#action',
      'x.ts#other',
      'x.ts#hook',
    ]);
  });

  test('every extension opt-in is listed with its reason', () => {
    for (const entry of EXTENSION_OPT_INS) expect(entry.reason, entry.file).toBeTruthy();
  });

  test('exactly the opted-in handlers accept a job token', () => {
    const found = [...rootSources].flatMap(([file, text]) => optInsIn(relToCurvenote(file), text));
    expect([...new Set(found)].sort()).toEqual([...EXPECTED_OPT_INS].sort());
  });

  test('scms-server backend mentions the opt-in only where it is defined', () => {
    const backend = path.join(CURVENOTE_DIR, BACKEND_DIR);
    const found = [...backendSources].flatMap(([file, text]) =>
      mentionLines(path.relative(backend, file).split(path.sep).join('/'), text),
    );
    expect(found.sort()).toEqual([...ALLOWED_BACKEND_MENTIONS].sort());
  });
});

/**
 * The opt-in list above matches the literal option name in route files only. This also follows
 * imports and usages, in every source file of the app, the sites and the extensions (not only the
 * route roots), so a shared options object in `app/lib`, a computed key, or the raw verifier
 * imported from the package index cannot opt a route in unseen.
 */
const APP_ROOT_PATTERNS = [
  'platform/scms/app',
  'ee/sites/src',
  'extensions/*/packages/*/src',
  'extensions/plugins/*/src',
];

/** scms-server backend files that may use the raw job token verifiers: where they are defined, and the two that wrap them for routes. */
const RAW_VERIFIER_USERS = [
  'context.server.ts',
  'jobTokenContext.server.ts',
  'machine-tokens/renew.server.ts',
  'machine-tokens/verify.server.ts',
];

function appSourceFiles(): string[] {
  return APP_ROOT_PATTERNS.flatMap((pattern) =>
    pattern.includes('*') ? expand(pattern) : [pattern],
  )
    .filter((rel) => existsSync(path.join(CURVENOTE_DIR, rel)))
    .flatMap((rel) => sourceFiles(path.join(CURVENOTE_DIR, rel)));
}

/** The scan's findings, as `file#handler: kind name` lines, for the kinds asked. */
function linesOf(
  scan: ReadonlyMap<string, TokenUsage[]>,
  kinds: TokenUsageKind[],
  rel: (file: string) => string = relToCurvenote,
) {
  return [...scan].flatMap(([file, usages]) =>
    usages
      .filter((usage) => kinds.includes(usage.kind))
      .map((usage) => `${rel(file)}#${usage.handler}: ${usage.kind} ${usage.name}`),
  );
}

describe('job token opt-ins follow imports and usages', () => {
  const backend = path.join(CURVENOTE_DIR, BACKEND_DIR);
  const backendRel = (file: string) => path.relative(backend, file).split(path.sep).join('/');
  // Each source file is read and parsed once, here; the tests below only filter the findings
  let appScan: Map<string, TokenUsage[]>;
  let backendScan: Map<string, TokenUsage[]>;
  beforeAll(() => {
    appScan = scanTokenUsages(appSourceFiles());
    backendScan = scanTokenUsages(sourceFiles(backend));
  }, SCAN_TIMEOUT_MS);

  test('the scanner sees a shared options object, a computed key, the raw verifier and an aliased or namespaced verifier', () => {
    const lib =
      'export const WORKER_OPTS = { allowJobHandshake: true, allowJobToken: true } as const;';
    const route = [
      "import { withContext, verifyJobToken, renewJobTokenForRequest as renew } from '@curvenote/scms-server';",
      "import * as scms from '@curvenote/scms-server';",
      "import { WORKER_OPTS } from '../../lib/opts.server';",
      'export async function action(args) {',
      '  await withContext(args, WORKER_OPTS);',
      "  await withContext(args, { [['allow', 'JobToken'].join('')]: true } as any);",
      '  await withContext(args, { ...WORKER_OPTS });',
      '  await withContext(args, { noTokens: true });',
      '  await renew(args.request, "id", []);',
      '}',
      'export async function loader(args) {',
      "  return scms['verify' + 'JobToken'](token, keys, {});",
      '}',
      'export const other = (args) => scms.verifyJobTokenFromRequest(args.request);',
    ].join('\n');
    expect(tokenUsages('lib.ts', lib).map((u) => u.kind)).toEqual(['optIn']);
    expect(tokenUsages('route.tsx', route).map((u) => `${u.handler}: ${u.kind} ${u.name}`)).toEqual(
      [
        '<module>: rawVerifier verifyJobToken',
        'action: opaqueOptions withContext',
        'action: opaqueOptions withContext',
        'action: opaqueOptions withContext',
        'action: optIn renewJobTokenForRequest',
        'loader: computedMember scms',
        'other: optIn verifyJobTokenFromRequest',
      ],
    );
  });

  test('in the app, the sites and the extensions, only the listed handlers opt in, wherever the opt-in is written', () => {
    expect(appScan.size).toBeGreaterThan(100);
    const found = linesOf(appScan, ['optIn']).map((line) => line.split(':')[0]);
    expect([...new Set(found)].sort()).toEqual([...EXPECTED_OPT_INS].sort());
  });

  test('no app, site or extension source passes withContext options a scan cannot read, uses the raw verifiers, or reaches scms-server by a computed member', () => {
    expect(linesOf(appScan, ['opaqueOptions', 'rawVerifier', 'computedMember'])).toEqual([]);
  });

  test('in scms-server, only the definitions and the route wrappers use the raw verifiers, and no options are opaque', () => {
    const users = linesOf(backendScan, ['rawVerifier'], backendRel).map(
      (line) => line.split('#')[0],
    );
    expect([...new Set(users)].sort()).toEqual([...RAW_VERIFIER_USERS].sort());
    expect(linesOf(backendScan, ['opaqueOptions', 'computedMember'], backendRel)).toEqual([]);
  });

  test('the package index does not export the raw job token verifiers', () => {
    for (const name of ['verifyJobToken', 'renewJobToken', 'checkJobTokenClaims']) {
      expect(name in server, name).toBe(false);
    }
  });
});
