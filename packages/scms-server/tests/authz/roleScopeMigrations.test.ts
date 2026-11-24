/* eslint-disable import/no-extraneous-dependencies */
/**
 * The role-scope migration kit's guard.
 *
 * A change to a system role's default scopes (`DEFAULT_SYSTEM_ROLE_SCOPES`) must reach existing
 * databases, so it comes with a role-scope migration: a SQL migration whose first lines are a
 * machine-readable header, one line per step,
 *
 *   -- scms-auth:add-scopes target=system_role role=USER scopes=work:create,app:uploads:create
 *   -- scms-auth:add-scopes target=holders-of holds=site:submissions:read add=site:read
 *   -- scms-auth:remove-scopes target=system_role role=SYSTEM_SERVICE scopes=system:admin
 *
 * and every such migration has a down script in `prisma/scripts/down/` with the same
 * folder name. The guard replays the headers over a frozen baseline of the defaults and checks the
 * result is today's defaults, so a default cannot change without a migration (or the reverse).
 *
 * The SQL itself is run against a real database by
 * `platform/scms/tests/integration/auth/role-scope-migrations.spec.ts` (E2E · scms).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { SCOPE_ALIASES, flattenScopeTree, scopes } from '@curvenote/scms-core/server';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';
import { EXTENSION_ADMIN_SCOPES } from '../../src/backend/adminScopes.js';
import { BASELINE_SYSTEM_ROLE_SCOPES } from './fixtures/baselineSystemRoleScopes.js';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS_DIR = path.join(CURVENOTE_ROOT, 'prisma/schema/migrations');
const DOWN_DIR = path.join(CURVENOTE_ROOT, 'prisma/scripts/down');

/** Role-scope migrations sort after this one; anything older is not one. */
const FIRST_ROLE_SCOPE_MIGRATION_AFTER = '20261114120000';

type ScopeStep =
  | { kind: 'add' | 'remove'; target: 'system_role'; role: SystemRole; scopes: string[] }
  | { kind: 'add'; target: 'holders-of'; holds: string; add: string };

const HEADER_LINE = /^--\s*scms-auth:(add|remove)-scopes\b(.*)$/;

function parseStep(folder: string, line: string): ScopeStep {
  const match = HEADER_LINE.exec(line);
  if (!match) throw new Error(`${folder}: not a scms-auth header line: ${line}`);
  const kind = match[1] as 'add' | 'remove';
  // key=value pairs; anything else on the line (a trailing note) is ignored
  const fields: Record<string, string> = {};
  for (const token of match[2].trim().split(/\s+/)) {
    const eq = token.indexOf('=');
    if (eq > 0) fields[token.slice(0, eq)] = token.slice(eq + 1);
  }
  if (fields.target === 'system_role') {
    const role = fields.role;
    if (!role || !(Object.values(SystemRole) as string[]).includes(role)) {
      throw new Error(`${folder}: unknown system role '${role}' in: ${line}`);
    }
    const list = (fields.scopes ?? '').split(',').filter(Boolean);
    if (list.length === 0) throw new Error(`${folder}: no scopes in: ${line}`);
    return { kind, target: 'system_role', role: role as SystemRole, scopes: list };
  }
  if (fields.target === 'holders-of') {
    if (kind !== 'add') throw new Error(`${folder}: holders-of steps only add: ${line}`);
    if (!fields.holds || !fields.add) throw new Error(`${folder}: holds= and add= needed: ${line}`);
    return { kind, target: 'holders-of', holds: fields.holds, add: fields.add };
  }
  throw new Error(`${folder}: unknown target '${fields.target}' in: ${line}`);
}

/**
 * Every migration folder whose migration.sql starts with scms-auth header lines, in folder order,
 * with its steps. The header is the leading block of `--` comment lines.
 */
function readScopeSteps(migrationsDir: string): { folder: string; steps: ScopeStep[] }[] {
  const out: { folder: string; steps: ScopeStep[] }[] = [];
  for (const folder of readdirSync(migrationsDir).sort()) {
    const file = path.join(migrationsDir, folder, 'migration.sql');
    if (!existsSync(file)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    const steps: ScopeStep[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('--')) break;
      if (HEADER_LINE.test(line)) steps.push(parseStep(folder, line));
    }
    if (steps.length > 0) out.push({ folder, steps });
  }
  return out;
}

/** The up SQL without `--` comments, so the header's own text is not read as SQL. */
function upSql(folder: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, folder, 'migration.sql'), 'utf8')
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
}

/** Every `'[...]'` string literal in the SQL (cast or not), parsed as a JSON array of strings. */
function jsonbArrayLiterals(folder: string, sql: string): string[][] {
  const literals: string[][] = [];
  for (const match of sql.matchAll(/'(\[[^']*\])'/g)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1]);
    } catch {
      throw new Error(`${folder}: not a JSON array literal: ${match[1]}`);
    }
    if (!Array.isArray(parsed) || !parsed.every((s) => typeof s === 'string')) {
      throw new Error(`${folder}: not an array of scope strings: ${match[1]}`);
    }
    literals.push(parsed as string[]);
  }
  return literals;
}

const sorted = (list: readonly string[]) => Array.from(new Set(list)).sort();

const migrations = readScopeSteps(MIGRATIONS_DIR);

describe('role-scope migrations', () => {
  test("every system role's default scopes equal the baseline plus the add steps minus the remove steps", () => {
    const expected: Record<string, Set<string>> = {};
    for (const role of Object.values(SystemRole)) {
      expected[role] = new Set(BASELINE_SYSTEM_ROLE_SCOPES[role] ?? []);
    }
    for (const { steps } of migrations) {
      for (const step of steps) {
        if (step.target === 'system_role') {
          for (const scope of step.scopes) {
            if (step.kind === 'add') expected[step.role].add(scope);
            else expected[step.role].delete(scope);
          }
        } else {
          // a holders-of step reaches a code default that holds the scope, as it reaches the row
          for (const set of Object.values(expected)) {
            if (set.has(step.holds)) set.add(step.add);
          }
        }
      }
    }
    const want = Object.fromEntries(
      Object.entries(expected).map(([role, set]) => [role, sorted([...set])]),
    );
    const have = Object.fromEntries(
      Object.values(SystemRole).map((role) => [role, sorted(DEFAULT_SYSTEM_ROLE_SCOPES[role])]),
    );
    expect(have).toEqual(want);
  });

  test('every scope a step adds is a registered scope', () => {
    // Core scopes, the canonical names of the aliased extension scopes, and the
    // extension scopes of the ADMIN list. Core cannot load an extension, so those are
    // the literal groups of extensionAdminScopes.json, which the platform guard
    // tests/guards/admin-scopes.test.ts checks against each extension that is checked out. A
    // deployment without an extension then holds scopes nothing checks, which grants nothing.
    const registered = new Set([
      ...flattenScopeTree(scopes),
      ...Object.values(SCOPE_ALIASES),
      ...Object.values(EXTENSION_ADMIN_SCOPES).flat(),
    ]);
    const unknown: string[] = [];
    for (const { folder, steps } of migrations) {
      for (const step of steps) {
        if (step.kind !== 'add') continue;
        const added = step.target === 'system_role' ? step.scopes : [step.add];
        for (const scope of added) if (!registered.has(scope)) unknown.push(`${folder}: ${scope}`);
        // `holds=` may name a legacy alias, so it is only checked for shape
        if (step.target === 'holders-of' && !/^[a-z]+(?::[a-z0-9-]+)+$/.test(step.holds)) {
          unknown.push(`${folder}: holds=${step.holds}`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });

  test("every SQL literal array in a migration equals its header's scopes", () => {
    const problems: string[] = [];
    for (const { folder, steps } of migrations) {
      const allowed = steps.flatMap((step) =>
        step.target === 'system_role'
          ? [sorted(step.scopes)]
          : [sorted([step.holds]), sorted([step.add])],
      );
      const key = (list: string[]) => JSON.stringify(list);
      const allowedKeys = new Set(allowed.map(key));
      // '[]' (an empty default, e.g. in coalesce) names no scope
      const literals = jsonbArrayLiterals(folder, upSql(folder))
        .filter((literal) => literal.length > 0)
        .map(sorted);
      for (const literal of literals) {
        if (!allowedKeys.has(key(literal)))
          problems.push(`${folder}: ${key(literal)} not in header`);
      }
      // and every header step is written in the SQL
      const literalKeys = new Set(literals.map(key));
      for (const list of allowed) {
        if (!literalKeys.has(key(list))) problems.push(`${folder}: header ${key(list)} not in SQL`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('every migration with a scms-auth header has a down script with the same folder name', () => {
    const problems: string[] = [];
    for (const { folder } of migrations) {
      const down = path.join(DOWN_DIR, `${folder}.sql`);
      if (!existsSync(down)) {
        problems.push(`${folder}: no prisma/scripts/down/${folder}.sql`);
        continue;
      }
      // the down removes what the up logged under this folder name
      if (!readFileSync(down, 'utf8').includes(`'${folder}'`)) {
        problems.push(`${folder}: the down script does not name '${folder}'`);
      }
      if (!upSql(folder).includes(`'${folder}'`)) {
        problems.push(`${folder}: the up does not log data.migration = '${folder}'`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('no scms-auth migration contains DROP, DELETE FROM "SystemRoleScope" or DELETE FROM "Role"', () => {
    const problems: string[] = [];
    for (const { folder } of migrations) {
      const sql = upSql(folder);
      if (/\bDROP\b/i.test(sql)) problems.push(`${folder}: DROP`);
      if (/DELETE\s+FROM\s+(?:"public"\.)?"SystemRoleScope"/i.test(sql)) {
        problems.push(`${folder}: DELETE FROM "SystemRoleScope"`);
      }
      if (/DELETE\s+FROM\s+(?:"public"\.)?"Role"/i.test(sql)) {
        problems.push(`${folder}: DELETE FROM "Role"`);
      }
    }
    expect(problems).toEqual([]);
  });

  test(`the migration folders with a scms-auth header sort after ${FIRST_ROLE_SCOPE_MIGRATION_AFTER}`, () => {
    const early = migrations
      .map(({ folder }) => folder)
      .filter((folder) => folder <= FIRST_ROLE_SCOPE_MIGRATION_AFTER);
    expect(early).toEqual([]);
  });

  // A role-scope migration written without a header would escape every check above
  test(`every migration after ${FIRST_ROLE_SCOPE_MIGRATION_AFTER} that writes role scopes carries a scms-auth header`, () => {
    const withHeader = new Set(migrations.map(({ folder }) => folder));
    const writesRoleScopes =
      /\bUPDATE\s+(?:"public"\.)?"(?:SystemRoleScope|Role)"|\bINSERT\s+INTO\s+(?:"public"\.)?"SystemRoleScope"/i;
    const missing = readdirSync(MIGRATIONS_DIR)
      .sort()
      .filter((folder) => folder > FIRST_ROLE_SCOPE_MIGRATION_AFTER)
      .filter((folder) => existsSync(path.join(MIGRATIONS_DIR, folder, 'migration.sql')))
      .filter((folder) => writesRoleScopes.test(upSql(folder)))
      .filter((folder) => !withHeader.has(folder));
    expect(missing).toEqual([]);
  });

  // Every statement that changes a role's scopes, in an up or its down, touches a
  // row only when its scopes are a jsonb array of strings (the integration spec runs the odd rows)
  test('every statement that changes role scopes, up and down, is limited to arrays of strings', () => {
    const changesScopes =
      /\bUPDATE\s+(?:"public"\.)?"(?:SystemRoleScope|Role)"|\bDO\s+UPDATE\b|\bDELETE\s+FROM\s+(?:"public"\.)?"(?:SystemRoleScope|Role)"/i;
    const problems: string[] = [];
    for (const { folder } of migrations) {
      const down = path.join(DOWN_DIR, `${folder}.sql`);
      const files: [string, string][] = [['up', upSql(folder)]];
      if (existsSync(down)) {
        files.push([
          'down',
          readFileSync(down, 'utf8')
            .split('\n')
            .map((line) => line.replace(/--.*$/, ''))
            .join('\n'),
        ]);
      }
      for (const [which, sql] of files) {
        sql.split(';').forEach((statement, i) => {
          if (!changesScopes.test(statement)) return;
          const guarded =
            /jsonb_typeof\(\s*[\w."]*scopes\s*\)\s*=\s*'array'/.test(statement) &&
            /jsonb_typeof\(\s*\w+\s*\)\s*<>\s*'string'/.test(statement);
          if (!guarded) problems.push(`${folder} (${which}), statement ${i + 1}`);
        });
      }
    }
    expect(problems).toEqual([]);
  });

  test('a down script exists only for a scms-auth migration', () => {
    const folders = new Set(migrations.map(({ folder }) => folder));
    const orphans = existsSync(DOWN_DIR)
      ? readdirSync(DOWN_DIR)
          .filter((file) => file.endsWith('.sql'))
          .map((file) => file.replace(/\.sql$/, ''))
          .filter((folder) => !folders.has(folder))
      : [];
    expect(orphans).toEqual([]);
  });
});
