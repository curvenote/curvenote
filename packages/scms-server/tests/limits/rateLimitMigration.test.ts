/**
 * The hand-written migration creates the rate limit counter table, UNLOGGED (no WAL; a
 * crash empties it, which only resets the windows), with its primary key and expiry index, and
 * touches no other table. Row level security is left off, like every other table here: the app
 * connects as the owner either way.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS = `${CURVENOTE_ROOT}prisma/schema/migrations`;
const FOLDER = '20261114193000_add_rate_limit_counter';

function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('the RateLimitCounter migration', () => {
  const sql = readFileSync(`${MIGRATIONS}/${FOLDER}/migration.sql`, 'utf8');

  it('creates RateLimitCounter UNLOGGED with the primary key and the expires_at index', () => {
    expect(statements(sql)).toEqual([
      "SET lock_timeout = '5s'",
      'CREATE UNLOGGED TABLE "RateLimitCounter" ( "key" TEXT NOT NULL, "window_start" BIGINT NOT NULL, "count" INTEGER NOT NULL, "expires_at" BIGINT NOT NULL, CONSTRAINT "RateLimitCounter_pkey" PRIMARY KEY ("key","window_start") )',
      'CREATE INDEX "RateLimitCounter_expires_at_idx" ON "RateLimitCounter"("expires_at")',
      'RESET lock_timeout',
    ]);
  });

  it('no RLS, and no ALTER or DROP of another table', () => {
    const code = statements(sql).join(';').toUpperCase();
    for (const forbidden of ['ALTER TABLE', 'DROP', 'ROW LEVEL SECURITY', 'UPDATE ', 'DELETE']) {
      expect(code).not.toContain(forbidden);
    }
  });

  it('rate-limit.prisma declares the model', () => {
    const schema = readFileSync(`${CURVENOTE_ROOT}prisma/schema/rate-limit.prisma`, 'utf8');
    const model = schema.slice(schema.indexOf('model RateLimitCounter {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(/^\s*key\s+String\s*$/m);
    expect(body).toMatch(/^\s*window_start\s+BigInt\s*$/m);
    expect(body).toMatch(/^\s*count\s+Int\s*$/m);
    expect(body).toMatch(/^\s*expires_at\s+BigInt\s*$/m);
    expect(body).toMatch(/@@id\(\[key, window_start\]\)/);
    expect(body).toMatch(/@@index\(\[expires_at\]\)/);
  });

  it('sorts after the stale job reaper and job token details migrations', () => {
    const folders = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const previous of [
      '20261114190000_seed_stale_job_reaper_cron',
      '20261114192000_add_job_token_details',
    ]) {
      expect(folders).toContain(previous);
      expect(folders.indexOf(FOLDER)).toBeGreaterThan(folders.indexOf(previous));
    }
  });
});
