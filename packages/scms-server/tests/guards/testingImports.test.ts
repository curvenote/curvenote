/* eslint-disable import/no-extraneous-dependencies */
/**
 * The shared test fixtures are test code. No product module imports
 * `@curvenote/scms-server/testing` or a file under scms-server's `src/testing/`, so test secrets and
 * fixture users never reach a build that serves requests.
 *
 * Test code is a `*.test.*` or `*.spec.*` file, anything under a `tests/` directory, and
 * `src/testing/` itself.
 */
import path from 'node:path';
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

const TESTING_DIR = path.join(CURVENOTE_DIR, 'packages/scms-server/src/testing');

/** Every module specifier in `src`: static imports and re-exports, `import()` and `require()`. */
const SPECIFIER = /(?:\bfrom|\bimport|\brequire\s*\()\s*\(?\s*['"]([^'"]+)['"]/g;

function isTestCode(rel: string): boolean {
  return (
    TEST_FILE.test(rel) ||
    rel.split('/').includes('tests') ||
    rel.startsWith('packages/scms-server/src/testing/')
  );
}

/** Whether `spec`, imported from `file`, names the fixture module. */
function namesTesting(file: string, spec: string): boolean {
  if (/^@curvenote\/scms-server\/testing(\/|$)/.test(spec)) return true;
  if (/(^|\/)src\/testing(\/|$)/.test(spec)) return true;
  if (spec.startsWith('.')) {
    const target = path.resolve(path.dirname(file), spec);
    return target === TESTING_DIR || target.startsWith(`${TESTING_DIR}${path.sep}`);
  }
  return false;
}

function importsOf(file: string, src: string): string[] {
  return [...src.matchAll(SPECIFIER)].map((m) => m[1]).filter((spec) => namesTesting(file, spec));
}

describe('only test code imports the shared fixtures', () => {
  // Every product module is read and parsed once, here; the test only checks the result
  let productImports: string[];
  beforeAll(() => {
    productImports = scanRoots()
      .flatMap(sourceFilesUnder)
      .filter((file) => !isTestCode(relToCurvenote(file)))
      .flatMap((file) =>
        importsOf(file, sourceText(file)).map((spec) => `${relToCurvenote(file)} imports ${spec}`),
      );
  }, SCAN_TIMEOUT_MS);

  test('the matcher sees the package path, a src/testing path and a relative path into it', () => {
    const product = path.join(CURVENOTE_DIR, 'packages/scms-server/src/backend/x.server.ts');
    const src = [
      "import { users } from '@curvenote/scms-server/testing';",
      "export { legacy } from '../../src/testing/index.js';",
      "const m = await import('../testing/index.js');",
      "import { withContext } from '@curvenote/scms-server';",
      "import { testing } from './testing.js';",
    ].join('\n');
    expect(importsOf(product, src)).toEqual([
      '@curvenote/scms-server/testing',
      '../../src/testing/index.js',
      '../testing/index.js',
    ]);
  });

  test('no product module imports @curvenote/scms-server/testing or src/testing/', () => {
    expect(productImports).toEqual([]);
  });
});
