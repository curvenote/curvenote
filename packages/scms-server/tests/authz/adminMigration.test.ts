/* eslint-disable import/no-extraneous-dependencies */
/**
 * The ADMIN role's scopes become data. Its code default becomes `ADMIN_SYSTEM_SCOPES`, and
 * the role-scope migration `20261114200000_admin_explicit_scopes` merges that list into an existing
 * ADMIN `SystemRoleScope` row (an operator may have edited it at /app/system/roles), or inserts the
 * row when it is missing, with one `ROLE_UPDATED` audit row when it changes anything. Its down
 * script removes exactly what the audit row logged.
 *
 * Text checks, no database: the SQL is run against Postgres by
 * `platform/scms/tests/integration/auth/role-scope-migrations.spec.ts`. The kit's generic checks
 * (header and literals agree, a down script exists) are in `roleScopeMigrations.test.ts`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { ADMIN_SYSTEM_SCOPES } from '../../src/backend/adminScopes.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const FOLDER = '20261114200000_admin_explicit_scopes';
const UP = path.join(CURVENOTE_ROOT, 'prisma/schema/migrations', FOLDER, 'migration.sql');
const DOWN = path.join(CURVENOTE_ROOT, 'prisma/scripts/down', `${FOLDER}.sql`);

const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const LATER_ADMIN_STEP = /^-- scms-auth:add-scopes target=system_role role=ADMIN scopes=(\S+)$/m;

/** ADMIN_SYSTEM_SCOPES less the scopes a later role-scope migration adds to the ADMIN row. */
function scopesAtThisMigration(): string[] {
  const migrations = path.dirname(path.dirname(UP));
  const later = readdirSync(migrations)
    .filter((folder) => folder > FOLDER)
    .flatMap((folder) => {
      const match = LATER_ADMIN_STEP.exec(read(path.join(migrations, folder, 'migration.sql')));
      return match ? match[1].split(',') : [];
    });
  return ADMIN_SYSTEM_SCOPES.filter((scope) => !later.includes(scope));
}
/** SQL without `--` comments, so the header and notes are not read as SQL. */
const code = (sql: string) =>
  sql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
const sorted = (list: readonly string[]) => Array.from(new Set(list)).sort();
/** SQL without string literals, so a scope name such as site:submissions:delete is not a keyword. */
const keywords = (sql: string) => code(sql).replace(/'[^']*'/g, "''");

describe('the ADMIN explicit scopes migration', () => {
  test('the migration exists, with the one header step: add ADMIN_SYSTEM_SCOPES to the ADMIN row', () => {
    const sql = read(UP);
    expect(sql, `${FOLDER}/migration.sql`).not.toBe('');
    const header = sql
      .split('\n')
      .filter((line) => /^--\s*scms-auth:/.test(line.trim()))
      .map((line) => line.trim());
    expect(header).toHaveLength(1);
    const match = /^-- scms-auth:add-scopes target=system_role role=ADMIN scopes=(\S+)$/.exec(
      header[0],
    );
    expect(match, header[0]).not.toBeNull();
    expect(sorted(match![1].split(','))).toEqual(sorted(scopesAtThisMigration()));
  });

  test("the migration's array equals ADMIN_SYSTEM_SCOPES, sorted, extension groups included", () => {
    // '[]' (an empty default, in coalesce) names no scope
    const literals = [...code(read(UP)).matchAll(/'(\[[^']*\])'/g)]
      .map((m) => JSON.parse(m[1]) as string[])
      .filter((list) => list.length > 0);
    expect(literals).toHaveLength(1);
    expect(literals[0]).toEqual(scopesAtThisMigration());
  });

  test('the migration only inserts or merges the ADMIN SystemRoleScope row and inserts Activity (no DROP, DELETE, ALTER)', () => {
    const sql = code(read(UP));
    expect(keywords(read(UP))).not.toMatch(/\b(DROP|DELETE|ALTER|TRUNCATE)\b/i);
    // the tables it writes (ON CONFLICT … DO UPDATE writes the row INSERT names)
    const written = [...sql.matchAll(/\b(?:INSERT\s+INTO|(?<!DO\s)UPDATE)\s+("?\w+"?)/gi)].map(
      (m) => m[1].replace(/"/g, ''),
    );
    expect(new Set(written)).toEqual(new Set(['SystemRoleScope', 'Activity']));
    // it merges (never replaces) and is idempotent: a row holding every scope is not touched
    expect(sql).toMatch(/ON CONFLICT \(role\) DO UPDATE/);
    expect(sql).toMatch(
      /jsonb_array_elements_text\("SystemRoleScope"\.scopes \|\| EXCLUDED\.scopes\)/,
    );
    expect(sql).toMatch(/WHERE NOT \("SystemRoleScope"\.scopes @> EXCLUDED\.scopes\)/);
    // the role it writes is ADMIN only
    expect(sql).not.toMatch(/SYSTEM_SERVICE|'USER'|'SERVICE'|'ANON'/);
    expect(sql).toMatch(/'ADMIN'/);
  });

  test('the migration logs inserted, added and its folder name, authored by the service account', () => {
    const sql = code(read(UP));
    expect(sql).toContain(`'${FOLDER}'`);
    expect(sql).toContain("'018b9034-d660-7a20-9135-5794c1eb0bfb'");
    expect(sql).toMatch(/'inserted',/);
    expect(sql).toMatch(/'added',/);
    expect(sql).toMatch(/service account row is missing/);
  });

  test('the down script exists, names this migration and touches only the ADMIN row', () => {
    const sql = read(DOWN);
    expect(sql, `prisma/scripts/down/${FOLDER}.sql`).not.toBe('');
    expect(sql).toContain(`'${FOLDER}'`);
    expect(sql).toMatch(/migration_reverted/);
    const body = code(sql);
    expect(keywords(sql)).not.toMatch(/\b(DROP|ALTER|TRUNCATE)\b/i);
    expect(body).not.toMatch(/"Role"/);
    expect(body).not.toMatch(/SYSTEM_SERVICE|'USER'|'SERVICE'|'ANON'/);
    // it deletes the ADMIN row only where the up inserted it
    for (const m of body.matchAll(/DELETE\s+FROM\s+"(\w+)"/gi))
      expect(m[1]).toBe('SystemRoleScope');
    expect(body).toMatch(/inserted/);
  });

  test("ADMIN's code default is ADMIN_SYSTEM_SCOPES; SYSTEM_SERVICE's is still [system:admin]", () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).toEqual([...ADMIN_SYSTEM_SCOPES]);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SYSTEM_SERVICE]).toEqual(['system:admin']);
  });
});
