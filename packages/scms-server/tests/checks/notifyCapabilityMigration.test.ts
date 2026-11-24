/* eslint-disable import/no-extraneous-dependencies */
/**
 * The migration that stores notify capability hashes adds one nullable column to
 * CheckServiceRun and nothing else, so it is safe to apply before any code uses it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../prisma/schema/migrations',
);
const SUFFIX = '_add_check_run_notify_secret_hash';
const SCHEMA = path.resolve(MIGRATIONS_DIR, '../work.prisma');

function migrationSql(): string {
  const dirs = readdirSync(MIGRATIONS_DIR).filter((d) => d.endsWith(SUFFIX));
  expect(dirs).toHaveLength(1);
  const file = path.join(MIGRATIONS_DIR, dirs[0], 'migration.sql');
  expect(existsSync(file)).toBe(true);
  return readFileSync(file, 'utf8');
}

/** SQL statements without comments or blank lines. */
function statements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('add_check_run_notify_secret_hash migration', () => {
  test('adds one nullable column only', () => {
    const sql = migrationSql();
    expect(statements(sql)).toEqual([
      "SET lock_timeout = '5s'",
      'ALTER TABLE "CheckServiceRun" ADD COLUMN "notify_secret_hash" TEXT',
      // lock_timeout is session-level, so the migration resets it for the next one
      'RESET lock_timeout',
    ]);
    expect(sql).not.toMatch(/NOT NULL|DROP|DEFAULT|UPDATE|INDEX/i);
  });

  test('the Prisma schema declares the column as an optional string', () => {
    const schema = readFileSync(SCHEMA, 'utf8');
    const model = schema.slice(schema.indexOf('model CheckServiceRun {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(/\n\s*notify_secret_hash\s+String\?/);
  });
});
