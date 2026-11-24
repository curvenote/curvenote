/**
 * The hand-written migration for `Job.token_version` is additive and nothing else, and
 * the Prisma schema says the same thing.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS = `${CURVENOTE_ROOT}prisma/schema/migrations`;
const FOLDER = '20261114120000_add_job_token_version';

/** The SQL without comments, one statement per entry. */
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('the Job.token_version migration', () => {
  const sql = readFileSync(`${MIGRATIONS}/${FOLDER}/migration.sql`, 'utf8');

  it('the migration only adds token_version INTEGER NOT NULL DEFAULT 1', () => {
    expect(statements(sql)).toEqual([
      "SET lock_timeout = '5s'",
      'ALTER TABLE "Job" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 1',
      // lock_timeout is session-level, so the migration resets it for the next one
      'RESET lock_timeout',
    ]);
    const code = statements(sql).join(';').toUpperCase();
    for (const forbidden of ['DROP', 'UPDATE ', 'ALTER TYPE', 'RENAME', 'DELETE', 'TRUNCATE']) {
      expect(code).not.toContain(forbidden);
    }
    expect(/CREATE (UNIQUE )?INDEX(?! CONCURRENTLY)/.test(code)).toBe(false);
  });

  it('job.prisma declares token_version Int @default(1)', () => {
    const schema = readFileSync(`${CURVENOTE_ROOT}prisma/schema/job.prisma`, 'utf8');
    const model = schema.slice(schema.indexOf('model Job {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(/^\s*token_version\s+Int\s+@default\(1\)\s*$/m);
  });

  it('the migration folder sorts after the last migration before it, whatever comes later', () => {
    const folders = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const previous = '20261106120000_replace_work_date_archived_with_archived';
    expect(folders).toContain(previous);
    expect(folders.indexOf(FOLDER)).toBeGreaterThan(folders.indexOf(previous));
  });
});
