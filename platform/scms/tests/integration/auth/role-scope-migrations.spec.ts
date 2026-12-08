/* eslint-disable import/no-extraneous-dependencies */
/**
 * Every role-scope migration, run against the real test database.
 *
 * A role-scope migration (`prisma/schema/migrations/<folder>/migration.sql` with a
 * `-- scms-auth:` header) adds scopes to `SystemRoleScope` and `Role` rows, writes one
 * `ROLE_UPDATED` Activity row per changed row (authored by the submissions service account) and has
 * a down script in `prisma/scripts/down/<folder>.sql` that removes exactly what was
 * logged. Here each migration's SQL is read from disk and run on rows shaped as before it, each test
 * inside one transaction that is rolled back, so the database is left as the reset made it.
 *
 * The header format and the static checks are in
 * `packages/scms-server/tests/authz/roleScopeMigrations.test.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Client } from 'pg';
import { ADMIN_SYSTEM_SCOPES } from '@curvenote/scms-server';

const CURVENOTE_ROOT = path.resolve(__dirname, '../../../../..');
const MIGRATIONS_DIR = path.join(CURVENOTE_ROOT, 'prisma/schema/migrations');
const DOWN_DIR = path.join(CURVENOTE_ROOT, 'prisma/scripts/down');
const SERVICE_ACCOUNT_ID = '018b9034-d660-7a20-9135-5794c1eb0bfb';

/** Rows the tests make; they are rolled back with everything else. */
const TEST_ROLE_ID = 'role-scope-migrations-test-role';
const KEPT = 'app:test:kept'; // held before the migration, never touched by it
const HAND_ADDED = 'app:test:hand-added'; // added by an admin after the migration ran
/** The system role row a holders-of step is tried on. */
const HOLDER_SYSTEM_ROLE = 'ANON';
const ADMIN_SCOPE = 'system:admin';

/**
 * Rows no migration may touch: `scopes` that is not a jsonb array, or an array
 * holding something other than strings. The helpers read the first as [] and ignore a custom role
 * holding the second, so a migration that turned them into arrays of strings would grant scopes.
 */
const NON_ARRAY_SCOPES: { name: string; json: string }[] = [
  { name: 'a JSON string', json: '"work:create"' },
  { name: 'a JSON object', json: '{"site:submissions:read": 1}' },
  { name: 'JSON null', json: 'null' },
];
const NON_STRING_ELEMENTS: { name: string; value: unknown }[] = [
  { name: 'a number', value: 5 },
  { name: 'an object', value: { scope: 'work:create' } },
  { name: 'null', value: null },
  { name: 'a nested array', value: ['work:create'] },
];

type Step =
  | { kind: 'add' | 'remove'; target: 'system_role'; role: string; scopes: string[] }
  | { kind: 'add'; target: 'holders-of'; holds: string; add: string };

function parseHeader(sql: string): Step[] {
  const steps: Step[] = [];
  for (const raw of sql.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('--')) break;
    const match = /^--\s*scms-auth:(add|remove)-scopes\b(.*)$/.exec(line);
    if (!match) continue;
    const fields: Record<string, string> = {};
    for (const token of match[2].trim().split(/\s+/)) {
      const eq = token.indexOf('=');
      if (eq > 0) fields[token.slice(0, eq)] = token.slice(eq + 1);
    }
    const kind = match[1] as 'add' | 'remove';
    if (fields.target === 'system_role') {
      steps.push({
        kind,
        target: 'system_role',
        role: fields.role,
        scopes: fields.scopes.split(','),
      });
    } else if (fields.target === 'holders-of' && kind === 'add') {
      steps.push({ kind, target: 'holders-of', holds: fields.holds, add: fields.add });
    } else {
      throw new Error(`unknown scms-auth header line: ${line}`);
    }
  }
  return steps;
}

const migrations = fs
  .readdirSync(MIGRATIONS_DIR)
  .sort()
  .map((folder) => ({ folder, file: path.join(MIGRATIONS_DIR, folder, 'migration.sql') }))
  .filter(({ file }) => fs.existsSync(file))
  .map(({ folder, file }) => {
    const up = fs.readFileSync(file, 'utf8');
    return { folder, up, steps: parseHeader(up) };
  })
  .filter(({ steps }) => steps.length > 0)
  .map((m) => ({ ...m, down: fs.readFileSync(path.join(DOWN_DIR, `${m.folder}.sql`), 'utf8') }));

/** A row the migration may change: a system role row, or a custom role row. */
type Target = { system: true; role: string } | { system: false; id: string };

/** What each step needs to find on the database before the migration runs, and adds. */
function plan(steps: Step[]) {
  const rows: { target: Target; before: string[]; added: string[] }[] = [];
  const systemRows = new Map<string, { before: Set<string>; added: Set<string> }>();
  const custom = { before: new Set<string>([KEPT]), added: new Set<string>() };
  let usesCustom = false;
  const systemRow = (role: string) => {
    if (!systemRows.has(role)) {
      systemRows.set(role, { before: new Set([KEPT]), added: new Set() });
    }
    return systemRows.get(role)!;
  };
  for (const step of steps) {
    if (step.target === 'system_role') {
      if (step.kind === 'remove') {
        throw new Error('remove-scopes steps are not covered yet: extend this spec with them');
      }
      const row = systemRow(step.role);
      for (const scope of step.scopes) row.added.add(scope);
    } else {
      const row = systemRow(HOLDER_SYSTEM_ROLE);
      row.before.add(step.holds);
      row.added.add(step.add);
      custom.before.add(step.holds);
      custom.added.add(step.add);
      usesCustom = true;
    }
  }
  for (const [role, row] of systemRows) {
    for (const scope of row.added) row.before.delete(scope);
    // The ADMIN migration merges only into a row that holds system:admin: the
    // row it finds holds the code default before it, [system:admin]
    if (role === 'ADMIN' && row.added.has(ADMIN_SCOPE)) {
      row.added.delete(ADMIN_SCOPE);
      row.before.add(ADMIN_SCOPE);
    }
    rows.push({ target: { system: true, role }, before: [...row.before], added: [...row.added] });
  }
  if (usesCustom) {
    for (const scope of custom.added) custom.before.delete(scope);
    rows.push({
      target: { system: false, id: TEST_ROLE_ID },
      before: [...custom.before],
      added: [...custom.added],
    });
  }
  return rows;
}

const sorted = (list: Iterable<string>) => Array.from(new Set(list)).sort();

/**
 * The scopes a row holding `scopes` ends with once every step has run: a holders-of step's `add`
 * reaches any row holding its `holds`, including a scope another step of the same migration names
 * (a USER row already holding work:create gets app:works:create-draft).
 */
function withHolderAdds(steps: Step[], scopes: string[]): string[] {
  const set = new Set(scopes);
  for (const step of steps) {
    if (step.target === 'holders-of' && set.has(step.holds)) set.add(step.add);
  }
  return [...set];
}

let client: Client;

async function setScopes(target: Target, scopes: string[]) {
  const json = JSON.stringify(sorted(scopes));
  const now = '2026-01-01T00:00:00.000Z';
  if (target.system) {
    await client.query(
      `INSERT INTO "SystemRoleScope" (role, date_created, date_modified, scopes)
       VALUES ($1::"SystemRole", $2, $2, $3::jsonb)
       ON CONFLICT (role) DO UPDATE SET scopes = EXCLUDED.scopes, date_modified = EXCLUDED.date_modified`,
      [target.role, now, json],
    );
  } else {
    await client.query(
      `INSERT INTO "Role" (id, date_created, date_modified, name, title, description, scopes, "createdBy")
       VALUES ($1, $2, $2, $1, 'Test role', 'Role-scope migration test', $3::jsonb, $4)
       ON CONFLICT (id) DO UPDATE SET scopes = EXCLUDED.scopes, date_modified = EXCLUDED.date_modified`,
      [target.id, now, json, SERVICE_ACCOUNT_ID],
    );
  }
}

/** Sets the row's scopes to this exact JSON (any jsonb, not only an array of strings). */
async function setRawScopes(target: Target, json: string) {
  const now = '2026-01-01T00:00:00.000Z';
  if (target.system) {
    await client.query(
      `INSERT INTO "SystemRoleScope" (role, date_created, date_modified, scopes)
       VALUES ($1::"SystemRole", $2, $2, $3::jsonb)
       ON CONFLICT (role) DO UPDATE SET scopes = EXCLUDED.scopes, date_modified = EXCLUDED.date_modified`,
      [target.role, now, json],
    );
  } else {
    await client.query(
      `INSERT INTO "Role" (id, date_created, date_modified, name, title, description, scopes, "createdBy")
       VALUES ($1, $2, $2, $1, 'Test role', 'Role-scope migration test', $3::jsonb, $4)
       ON CONFLICT (id) DO UPDATE SET scopes = EXCLUDED.scopes, date_modified = EXCLUDED.date_modified`,
      [target.id, now, json, SERVICE_ACCOUNT_ID],
    );
  }
}

/** Whether the row's scopes are exactly this JSON (jsonb equality: same types, same order). */
async function scopesEqual(target: Target, json: string): Promise<boolean> {
  const { rows } = target.system
    ? await client.query(
        `SELECT scopes = $2::jsonb AS same FROM "SystemRoleScope" WHERE role = $1::"SystemRole"`,
        [target.role, json],
      )
    : await client.query(`SELECT scopes = $2::jsonb AS same FROM "Role" WHERE id = $1`, [
        target.id,
        json,
      ]);
  return rows[0]?.same === true;
}

async function readRow(target: Target): Promise<{ scopes: string[]; date_modified: string }> {
  const { rows } = target.system
    ? await client.query(
        `SELECT scopes, date_modified FROM "SystemRoleScope" WHERE role = $1::"SystemRole"`,
        [target.role],
      )
    : await client.query(`SELECT scopes, date_modified FROM "Role" WHERE id = $1`, [target.id]);
  return { scopes: sorted(rows[0].scopes as string[]), date_modified: rows[0].date_modified };
}

/** The audit rows the migration wrote for this row (up, or the down's `migration_reverted`). */
async function auditRows(folder: string, target: Target, key = 'migration') {
  const { rows } = target.system
    ? await client.query(
        `SELECT activity_by_id, role_id, data FROM "Activity"
         WHERE activity_type = 'ROLE_UPDATED' AND data->>$1 = $2
           AND (data->>'system_role')::boolean AND data->>'role' = $3`,
        [key, folder, target.role],
      )
    : await client.query(
        `SELECT activity_by_id, role_id, data FROM "Activity"
         WHERE activity_type = 'ROLE_UPDATED' AND data->>$1 = $2 AND role_id = $3`,
        [key, folder, target.id],
      );
  return rows as { activity_by_id: string; role_id: string | null; data: Record<string, any> }[];
}

/**
 * Runs fn in a transaction that is always rolled back. The audit rows the migrations wrote when the
 * database was migrated (one up inserts the ADMIN row on an empty database, and logs it) are
 * removed first, inside the transaction, so each test sees only the rows its own runs write.
 */
async function rolledBack(fn: () => Promise<void>) {
  await client.query('BEGIN');
  try {
    await client.query(
      `DELETE FROM "Activity" WHERE activity_type = 'ROLE_UPDATED'
         AND (data ? 'migration' OR data ? 'migration_reverted')`,
    );
    await fn();
  } finally {
    await client.query('ROLLBACK');
  }
}

beforeAll(async () => {
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

afterAll(async () => {
  await client?.end();
});

describe('role-scope migrations on the database', () => {
  test('there is a role-scope migration to run, or this spec has nothing to check yet', () => {
    // With no role-scope migration, the loops below run no case.
    expect(Array.isArray(migrations)).toBe(true);
  });

  for (const { folder, up, down, steps } of migrations) {
    describe(folder, () => {
      const rows = plan(steps);

      test('each scms-auth migration, run on a row that lacks its scopes, adds exactly them and logs one ROLE_UPDATED row', async () => {
        await rolledBack(async () => {
          for (const row of rows) await setScopes(row.target, row.before);
          await client.query(up);
          for (const row of rows) {
            expect((await readRow(row.target)).scopes).toEqual(
              sorted([...row.before, ...row.added]),
            );
            const audit = await auditRows(folder, row.target);
            expect(audit).toHaveLength(1);
            expect(audit[0].activity_by_id).toBe(SERVICE_ACCOUNT_ID);
            expect(sorted(audit[0].data.added)).toEqual(sorted(row.added));
            expect(audit[0].data.migration).toBe(folder);
            expect(audit[0].data.inserted).toBe(false);
            if (row.target.system) {
              expect(audit[0].data).toMatchObject({ role: row.target.role, system_role: true });
            } else {
              expect(audit[0].role_id).toBe(row.target.id);
              expect(audit[0].data).toMatchObject({ role_id: row.target.id, custom_role: true });
            }
          }
        });
      });

      test('running it twice adds nothing the second time', async () => {
        await rolledBack(async () => {
          for (const row of rows) await setScopes(row.target, row.before);
          await client.query(up);
          const first = await Promise.all(rows.map((row) => readRow(row.target)));
          const counts = await Promise.all(rows.map((row) => auditRows(folder, row.target)));
          await client.query(up);
          for (const [i, row] of rows.entries()) {
            expect(await readRow(row.target)).toEqual(first[i]);
            expect((await auditRows(folder, row.target)).length - counts[i].length).toBe(0);
          }
        });
      });

      test('its down script removes exactly the logged scopes and keeps scopes an admin added by hand', async () => {
        await rolledBack(async () => {
          for (const row of rows) await setScopes(row.target, row.before);
          await client.query(up);
          for (const row of rows) {
            const { scopes } = await readRow(row.target);
            await setScopes(row.target, [...scopes, HAND_ADDED]);
          }
          await client.query(down);
          for (const row of rows) {
            expect((await readRow(row.target)).scopes).toEqual(sorted([...row.before, HAND_ADDED]));
            expect(await auditRows(folder, row.target, 'migration_reverted')).toHaveLength(1);
            // the up's audit row is kept: it is the record that the migration ran
            expect(await auditRows(folder, row.target)).toHaveLength(1);
          }
        });
      });

      test('a row that already holds every scope is not touched and not logged', async () => {
        await rolledBack(async () => {
          for (const row of rows) {
            await setScopes(row.target, withHolderAdds(steps, [...row.before, ...row.added]));
          }
          const before = await Promise.all(rows.map((row) => readRow(row.target)));
          await client.query(up);
          for (const [i, row] of rows.entries()) {
            expect(await readRow(row.target)).toEqual(before[i]);
            expect(await auditRows(folder, row.target)).toHaveLength(0);
          }
        });
      });

      // A system role row that holds a holders-of step's scope and is also named by a
      // system_role step of the same migration is changed twice (two audit rows); the down must
      // take back what both added, not one of them.
      const holderSteps = steps.filter((s) => s.target === 'holders-of');
      const roleSteps = steps.filter((s) => s.target === 'system_role' && s.kind === 'add');
      if (holderSteps.length > 0 && roleSteps.length > 0) {
        test('a row two steps change is changed by both, logged per step, and fully reverted by the down', async () => {
          await rolledBack(async () => {
            const targets = new Map<string, { before: string[]; after: Set<string> }>();
            for (const step of roleSteps) {
              if (step.target !== 'system_role') continue;
              const before = [KEPT, ...holderSteps.map((h) => (h as { holds: string }).holds)];
              const entry = targets.get(step.role) ?? {
                before: sorted(before),
                after: new Set(before),
              };
              for (const h of holderSteps) entry.after.add((h as { add: string }).add);
              for (const scope of step.scopes) entry.after.add(scope);
              targets.set(step.role, entry);
            }
            for (const [role, { before }] of targets) {
              await setScopes({ system: true, role }, before);
            }
            await client.query(up);
            for (const [role, { before, after }] of targets) {
              const target = { system: true, role } as const;
              expect((await readRow(target)).scopes).toEqual(sorted(after));
              const audit = await auditRows(folder, target);
              const logged = sorted(audit.flatMap((row) => row.data.added as string[]));
              expect(logged).toEqual(sorted([...after].filter((s) => !before.includes(s))));
              const onePerStep = steps.filter(
                (s) => (s.target === 'system_role' && s.role === role) || s.target === 'holders-of',
              ).length;
              expect(audit.length).toBeGreaterThan(1);
              expect(audit.length).toBeLessThanOrEqual(onePerStep);
            }
            await client.query(down);
            for (const [role, { before }] of targets) {
              expect((await readRow({ system: true, role })).scopes).toEqual(sorted(before));
            }
          });
        });
      }

      test('the up refuses when the service account row is missing', async () => {
        await rolledBack(async () => {
          // An empty temporary "User" hides the real table from the migration's unqualified name.
          await client.query('CREATE TEMP TABLE "User" (id text) ON COMMIT DROP');
          await expect(client.query(up)).rejects.toThrow(/service account row is missing/);
        });
      });

      // A row whose scopes is not a jsonb array of strings is never touched, by
      // the up or the down; a row a step would have changed is logged as skipped.
      const namedRoles = new Set(
        steps.flatMap((s) => (s.target === 'system_role' ? [s.role] : [])),
      );
      for (const odd of NON_ARRAY_SCOPES) {
        test(`odd rows: scopes that is ${odd.name} is left as it is by the up and the down`, async () => {
          await rolledBack(async () => {
            for (const row of rows) await setRawScopes(row.target, odd.json);
            await client.query(up);
            for (const row of rows) {
              expect(await scopesEqual(row.target, odd.json)).toBe(true);
              const audit = await auditRows(folder, row.target);
              expect(audit.filter((a) => 'added' in a.data)).toEqual([]);
              // a row named by a step is one the step would have changed: the skip is logged
              if (row.target.system && namedRoles.has(row.target.role)) {
                expect(audit.length).toBeGreaterThan(0);
                for (const a of audit) {
                  expect(a.data).toMatchObject({ skipped: true, migration: folder });
                  expect(typeof a.data.reason).toBe('string');
                }
              }
            }
            await client.query(down);
            for (const row of rows) expect(await scopesEqual(row.target, odd.json)).toBe(true);
          });
        });
      }

      for (const odd of NON_STRING_ELEMENTS) {
        test(`odd rows: an array holding ${odd.name} is left as it is and the skip is logged`, async () => {
          await rolledBack(async () => {
            const json = new Map<Target, string>();
            for (const row of rows) {
              json.set(row.target, JSON.stringify([...sorted(row.before), odd.value]));
              await setRawScopes(row.target, json.get(row.target)!);
            }
            await client.query(up);
            for (const row of rows) {
              // element types are never changed: the row is exactly as it was
              expect(await scopesEqual(row.target, json.get(row.target)!)).toBe(true);
              const audit = await auditRows(folder, row.target);
              expect(audit.filter((a) => 'added' in a.data)).toEqual([]);
              expect(audit.length).toBeGreaterThan(0);
              for (const a of audit) expect(a.data).toMatchObject({ skipped: true });
            }
            await client.query(down);
            for (const row of rows) {
              expect(await scopesEqual(row.target, json.get(row.target)!)).toBe(true);
            }
          });
        });
      }

      test('odd rows: the down skips a row whose scopes stopped being an array of strings after the up', async () => {
        await rolledBack(async () => {
          for (const row of rows) await setScopes(row.target, row.before);
          await client.query(up);
          const json = new Map<Target, string>();
          for (const row of rows) {
            const { scopes } = await readRow(row.target);
            json.set(row.target, JSON.stringify([...scopes, 7]));
            await setRawScopes(row.target, json.get(row.target)!);
          }
          await client.query(down);
          for (const row of rows) {
            expect(await scopesEqual(row.target, json.get(row.target)!)).toBe(true);
          }
        });
      });

      // A down run twice never takes scopes an admin added by hand in between
      test('the down run twice, with the same scopes added back by hand in between, keeps them', async () => {
        await rolledBack(async () => {
          for (const row of rows) await setScopes(row.target, row.before);
          await client.query(up);
          await client.query(down);
          for (const row of rows) {
            expect((await readRow(row.target)).scopes).toEqual(sorted(row.before));
            await setScopes(row.target, [...row.before, ...row.added, HAND_ADDED]);
          }
          await client.query(down);
          for (const row of rows) {
            expect((await readRow(row.target)).scopes).toEqual(
              sorted([...row.before, ...row.added, HAND_ADDED]),
            );
          }
        });
      });
    });
  }
});

/**
 * The role editor stores a legacy name as its ext: name, so after the up a
 * saved row may hold the ext: name only. The down then takes the ext: name out and puts the legacy
 * name back, so the role never ends with less than before the migration.
 */
describe('20261114180000_extension_scope_names and the role editor', () => {
  const FOLDER = '20261114180000_extension_scope_names';
  const upSql = () => fs.readFileSync(path.join(MIGRATIONS_DIR, FOLDER, 'migration.sql'), 'utf8');
  const downSql = () => fs.readFileSync(path.join(DOWN_DIR, `${FOLDER}.sql`), 'utf8');
  const targets: Target[] = [
    { system: true, role: HOLDER_SYSTEM_ROLE },
    { system: false, id: TEST_ROLE_ID },
  ];

  test('a row the editor canonicalised after the up gets its legacy name back from the down', async () => {
    await rolledBack(async () => {
      for (const target of targets) await setScopes(target, [KEPT, 'samples:read']);
      await client.query(upSql());
      for (const target of targets) {
        expect((await readRow(target)).scopes).toEqual(
          sorted([KEPT, 'samples:read', 'ext:samples:read']),
        );
        // what the editor saves: parseScopes replaces the legacy name by its ext: name
        await setScopes(target, [KEPT, 'ext:samples:read']);
      }
      await client.query(downSql());
      for (const target of targets) {
        expect((await readRow(target)).scopes).toEqual(sorted([KEPT, 'samples:read']));
      }
    });
  });

  test('a row with one name canonicalised and one not ends with both legacy names and no ext: name', async () => {
    await rolledBack(async () => {
      for (const target of targets) {
        await setScopes(target, [KEPT, 'samples:read', 'demo:compliance:admin']);
      }
      await client.query(upSql());
      for (const target of targets) {
        const { scopes } = await readRow(target);
        // the editor canonicalised one of the two names only
        await setScopes(target, [
          ...scopes.filter((s) => s !== 'demo:compliance:admin'),
          'ext:compliance:admin',
        ]);
      }
      await client.query(downSql());
      for (const target of targets) {
        expect((await readRow(target)).scopes).toEqual(
          sorted([KEPT, 'samples:read', 'demo:compliance:admin']),
        );
      }
    });
  });
});

/**
 * The ADMIN row. Unlike the earlier role-scope migrations, this one inserts the row when
 * it is missing (ADMIN's scopes become data), and its down deletes a row it inserted, unless the
 * row was edited by hand since, in which case it keeps the hand-added scopes and system:admin (the
 * code default before the migration).
 */
describe('20261114200000_admin_explicit_scopes on the ADMIN row', () => {
  const FOLDER = '20261114200000_admin_explicit_scopes';
  const ADMIN = { system: true, role: 'ADMIN' } as const;
  const CUSTOM = 'app:test:operator-custom';
  const read = (file: string) => fs.readFileSync(file, 'utf8');
  const upSql = () => read(path.join(MIGRATIONS_DIR, FOLDER, 'migration.sql'));
  const downSql = () => read(path.join(DOWN_DIR, `${FOLDER}.sql`));
  const LATER_ADMIN_STEP = /^-- scms-auth:add-scopes target=system_role role=ADMIN scopes=(\S+)$/m;
  const addedLater = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((folder) => folder > FOLDER)
    .flatMap((folder) => {
      const file = path.join(MIGRATIONS_DIR, folder, 'migration.sql');
      const match = fs.existsSync(file) ? LATER_ADMIN_STEP.exec(read(file)) : null;
      return match ? match[1].split(',') : [];
    });
  const AT_THIS_MIGRATION = ADMIN_SYSTEM_SCOPES.filter((scope) => !addedLater.includes(scope));

  async function deleteAdminRow() {
    await client.query(`DELETE FROM "SystemRoleScope" WHERE role = 'ADMIN'`);
  }
  async function adminRow(): Promise<string[] | null> {
    const { rows } = await client.query(
      `SELECT scopes FROM "SystemRoleScope" WHERE role = 'ADMIN'`,
    );
    return rows.length === 0 ? null : sorted(rows[0].scopes as string[]);
  }

  test('ADMIN row [system:admin] becomes ADMIN_SYSTEM_SCOPES, less what later migrations add, plus nothing else', async () => {
    await rolledBack(async () => {
      await setScopes(ADMIN, ['system:admin']);
      await client.query(upSql());
      expect(await adminRow()).toEqual(sorted(AT_THIS_MIGRATION));
      const audit = await auditRows(FOLDER, ADMIN);
      expect(audit).toHaveLength(1);
      expect(audit[0].data).toMatchObject({ role: 'ADMIN', system_role: true, inserted: false });
      expect(sorted(audit[0].data.added)).toEqual(
        sorted(AT_THIS_MIGRATION.filter((s) => s !== 'system:admin')),
      );
    });
  });

  test('ADMIN row edited to hold a custom scope keeps it and gains the list', async () => {
    await rolledBack(async () => {
      await setScopes(ADMIN, ['system:admin', 'system:users:read', CUSTOM]);
      await client.query(upSql());
      expect(await adminRow()).toEqual(sorted([...AT_THIS_MIGRATION, CUSTOM]));
      const [audit] = await auditRows(FOLDER, ADMIN);
      expect(audit.data.added).not.toContain('system:users:read');
      expect(audit.data.added).not.toContain(CUSTOM);
    });
  });

  test('no ADMIN row: one is inserted and inserted=true is logged; a re-run adds nothing; down deletes it', async () => {
    await rolledBack(async () => {
      await deleteAdminRow();
      await client.query(upSql());
      expect(await adminRow()).toEqual(sorted(AT_THIS_MIGRATION));
      const audit = await auditRows(FOLDER, ADMIN);
      expect(audit).toHaveLength(1);
      expect(audit[0].data.inserted).toBe(true);
      expect(sorted(audit[0].data.added)).toEqual(sorted(AT_THIS_MIGRATION));
      expect(audit[0].activity_by_id).toBe(SERVICE_ACCOUNT_ID);

      await client.query(upSql());
      expect(await auditRows(FOLDER, ADMIN)).toHaveLength(1);

      await client.query(downSql());
      expect(await adminRow()).toBeNull();
      const reverted = await auditRows(FOLDER, ADMIN, 'migration_reverted');
      expect(reverted).toHaveLength(1);
      expect(reverted[0].data.deleted).toBe(true);
    });
  });

  test('an inserted row edited by hand keeps the hand-added scope and system:admin after the down', async () => {
    await rolledBack(async () => {
      await deleteAdminRow();
      await client.query(upSql());
      await setScopes(ADMIN, [...AT_THIS_MIGRATION, CUSTOM]);
      await client.query(downSql());
      expect(await adminRow()).toEqual(sorted(['system:admin', CUSTOM]));
    });
  });

  test('down after a merge leaves the custom scope and system:admin', async () => {
    await rolledBack(async () => {
      await setScopes(ADMIN, ['system:admin', CUSTOM]);
      await client.query(upSql());
      await client.query(downSql());
      expect(await adminRow()).toEqual(sorted(['system:admin', CUSTOM]));
      // run twice, the down changes nothing more and logs nothing more
      await client.query(downSql());
      expect(await adminRow()).toEqual(sorted(['system:admin', CUSTOM]));
      expect(await auditRows(FOLDER, ADMIN, 'migration_reverted')).toHaveLength(1);
    });
  });

  // An operator who took system:admin off the ADMIN row meant admins not to hold it
  test('an ADMIN row without system:admin is skipped, and the skip is logged', async () => {
    await rolledBack(async () => {
      await setScopes(ADMIN, ['app:platform:admin', CUSTOM]);
      const before = await readRow(ADMIN);
      await client.query(upSql());
      expect(await readRow(ADMIN)).toEqual(before);
      const audit = await auditRows(FOLDER, ADMIN);
      expect(audit).toHaveLength(1);
      expect(audit[0].data).toMatchObject({ role: 'ADMIN', skipped: true });
      expect(audit[0].data.reason).toMatch(/system:admin/);
      expect('added' in audit[0].data).toBe(false);
      await client.query(downSql());
      expect(await readRow(ADMIN)).toEqual(before);
    });
  });

  test('a row already holding the whole list is not touched, not logged, and the down leaves it', async () => {
    await rolledBack(async () => {
      await setScopes(ADMIN, [...AT_THIS_MIGRATION]);
      const before = await readRow(ADMIN);
      await client.query(upSql());
      expect(await readRow(ADMIN)).toEqual(before);
      expect(await auditRows(FOLDER, ADMIN)).toHaveLength(0);
      await client.query(downSql());
      expect(await readRow(ADMIN)).toEqual(before);
    });
  });

  test('the migration never touches the SYSTEM_SERVICE row', async () => {
    await rolledBack(async () => {
      const service = { system: true, role: 'SYSTEM_SERVICE' } as const;
      await setScopes(service, ['system:admin']);
      await deleteAdminRow();
      await client.query(upSql());
      expect((await readRow(service)).scopes).toEqual(['system:admin']);
      await client.query(downSql());
      expect((await readRow(service)).scopes).toEqual(['system:admin']);
    });
  });
});
