/* eslint-disable import/no-extraneous-dependencies */
/**
 * No test sets a verified token or its claims on a real `Context` by hand (the job token's
 * `$jobPrincipal` and `$jobTokenClaims` included). A test that
 * needs a handshake, a CLI token, a session or a preview gets a real signed token from
 * `@curvenote/scms-server/testing` and lets the real verifier set these fields; a route test that
 * mocks the wrapper uses `routeCtx(...)`.
 *
 * Object-literal keys (`$handshakeClaims: claims`) do not match; only an assignment does.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  CURVENOTE_DIR,
  TEST_FILE,
  relToCurvenote,
  scanRoots,
  SCAN_TIMEOUT_MS,
  sourceFilesUnder,
  sourceText,
} from './scanRoots.js';

const ASSIGNMENT =
  /\.\s*\$(verifiedHandshakeToken|handshakeClaims|verifiedCurvenoteToken|verifiedSession|verifiedPreviewToken|jobPrincipal|jobTokenClaims)\s*=(?!=)/;

/**
 * Test files exempt from this rule, each with the reason. This list may only shrink: a file
 * leaves it when it is next touched and migrated.
 */
const ALLOWED: Record<string, string> = {};

/** This file holds matching strings as matcher fixtures. */
const SELF = fileURLToPath(import.meta.url);

function assigningFiles(): string[] {
  return scanRoots()
    .flatMap(sourceFilesUnder)
    .filter((file) => TEST_FILE.test(file) && file !== SELF)
    .filter((file) => ASSIGNMENT.test(sourceText(file)))
    .map(relToCurvenote)
    .sort();
}

describe('no test sets a private context field', () => {
  // Every test file is read once, here; the tests only compare the list
  let assigning: string[];
  beforeAll(() => {
    assigning = assigningFiles();
  }, SCAN_TIMEOUT_MS);

  test('the matcher sees an assignment and not a key, a comparison or a read', () => {
    expect(ASSIGNMENT.test('ctx.$verifiedHandshakeToken = token;')).toBe(true);
    expect(ASSIGNMENT.test('(ctx as any).$handshakeClaims= claims;')).toBe(true);
    expect(ASSIGNMENT.test('ctx\n  .$verifiedSession = true;')).toBe(true);
    expect(ASSIGNMENT.test('ctx.$verifiedPreviewToken=token')).toBe(true);
    expect(ASSIGNMENT.test('ctx.$jobPrincipal = principal;')).toBe(true);
    expect(ASSIGNMENT.test('(ctx as any).$jobTokenClaims = claims;')).toBe(true);
    expect(ASSIGNMENT.test('{ $jobPrincipal: principal }')).toBe(false);
    expect(ASSIGNMENT.test('{ $handshakeClaims: claims }')).toBe(false);
    expect(ASSIGNMENT.test('if (ctx.$verifiedCurvenoteToken === token) {}')).toBe(false);
    expect(ASSIGNMENT.test('expect(ctx.$handshakeClaims).toEqual(claims);')).toBe(false);
  });

  test('the scan covers scms-server, the SCMS app and the sites package', () => {
    const roots = scanRoots();
    expect(roots).toContain('packages/scms-server/src');
    expect(roots).toContain('packages/scms-server/tests');
    expect(roots).toContain('platform/scms/app');
    expect(roots).toContain('ee/sites/src');
  });

  test('no test file outside the allow-list assigns one', () => {
    const found = assigning;
    expect(found.filter((file) => !(file in ALLOWED))).toEqual([]);
  });

  test('every allow-list entry still assigns one and has a reason', () => {
    const found = new Set(assigning);
    for (const [file, reason] of Object.entries(ALLOWED)) {
      expect(reason.trim(), file).not.toBe('');
      // a file in a submodule that is not checked out cannot be read
      if (!existsSync(path.join(CURVENOTE_DIR, path.dirname(file)))) continue;
      expect(found.has(file), `${file} no longer assigns a private field: remove it`).toBe(true);
    }
  });
});
