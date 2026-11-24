/**
 * A loader or action answers a question about one site on the server with
 * `userHasSiteScope` (the helper `withAppSiteContext` asks), never with the browser's mirror
 * `clientHasScope` fed `userAdminBypass`: the mirror is for the browser, and the server has the
 * user's grants and the site id.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';

const ROUTES = path.dirname(fileURLToPath(import.meta.url));

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.(spec|test)\./.test(name) ? [full] : [];
  });
}

describe('server-side site checks', () => {
  test('no route feeds userAdminBypass to clientHasScope', () => {
    const offenders = routeFiles(ROUTES)
      .filter((file) =>
        /clientHasScope\(\s*\{[^}]*userAdminBypass\(/s.test(readFileSync(file, 'utf8')),
      )
      .map((file) => path.relative(ROUTES, file));
    expect(offenders).toEqual([]);
  });
});
