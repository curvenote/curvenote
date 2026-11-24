/**
 * The hand-written migration for `Job.token_details` adds one nullable JSONB column and
 * nothing else (a catalogue-only change), and the Prisma schema says the same thing.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS = `${CURVENOTE_ROOT}prisma/schema/migrations`;
const FOLDER = '20261114192000_add_job_token_details';

/** The SQL without comments, one statement per entry. */
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('the Job.token_details migration', () => {
  const sql = readFileSync(`${MIGRATIONS}/${FOLDER}/migration.sql`, 'utf8');

  it('adds token_details JSONB, nullable, nothing else', () => {
    expect(statements(sql)).toEqual([
      "SET lock_timeout = '5s'",
      'ALTER TABLE "Job" ADD COLUMN "token_details" JSONB',
      'RESET lock_timeout',
    ]);
    const code = statements(sql).join(';').toUpperCase();
    for (const forbidden of [
      'DROP',
      'UPDATE ',
      'ALTER TYPE',
      'RENAME',
      'DELETE',
      'TRUNCATE',
      'NOT NULL',
      'DEFAULT',
    ]) {
      expect(code).not.toContain(forbidden);
    }
  });

  it('job.prisma declares token_details Json?', () => {
    const schema = readFileSync(`${CURVENOTE_ROOT}prisma/schema/job.prisma`, 'utf8');
    const model = schema.slice(schema.indexOf('model Job {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(/^\s*token_details\s+Json\?\s*$/m);
  });

  it('sorts after the job token version and stale job reaper migrations', () => {
    const folders = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const previous of [
      '20261114120000_add_job_token_version',
      '20261114190000_seed_stale_job_reaper_cron',
    ]) {
      expect(folders).toContain(previous);
      expect(folders.indexOf(FOLDER)).toBeGreaterThan(folders.indexOf(previous));
    }
  });
});
