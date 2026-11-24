/**
 * For every migration and every down script: `lock_timeout` is session-level, so SQL that sets
 * it resets it as its last statement, and what runs after it in the same session keeps the server
 * default.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const PRISMA = fileURLToPath(new URL('../../../../prisma', import.meta.url));
const MIGRATIONS = `${PRISMA}/schema/migrations`;
const DOWN_SCRIPTS = `${PRISMA}/scripts/down`;

/** The SQL without comments, one statement per entry. */
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const files = [
  ...readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${MIGRATIONS}/${entry.name}/migration.sql`),
  ...readdirSync(DOWN_SCRIPTS)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => `${DOWN_SCRIPTS}/${name}`),
].sort();

const setting = files
  .map((file) => ({ file, list: statements(readFileSync(file, 'utf8')) }))
  .filter(({ list }) => list.some((s) => /^SET lock_timeout\b/i.test(s)));

describe('lock_timeout in migrations and down scripts', () => {
  test('some migrations and some down scripts set lock_timeout', () => {
    expect(setting.some(({ file }) => file.startsWith(MIGRATIONS))).toBe(true);
    expect(setting.some(({ file }) => file.startsWith(DOWN_SCRIPTS))).toBe(true);
  });

  test.each(setting.map(({ file, list }) => [file.slice(PRISMA.length + 1), list] as const))(
    '%s resets lock_timeout as its last statement',
    (_, list) => {
      expect(list[list.length - 1]).toMatch(/^RESET lock_timeout$/i);
    },
  );
});
