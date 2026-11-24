/**
 * The hand-written migration seeds one built-in cron row for the stale job reaper,
 * disabled, idempotently, and does nothing else.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS = `${CURVENOTE_ROOT}prisma/schema/migrations`;
const FOLDER = '20261114190000_seed_stale_job_reaper_cron';

/** The SQL without comments, one statement per entry, whitespace collapsed. */
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** The INSERT's column list zipped with its SELECT list. */
function insertedRow(insert: string): Record<string, string> {
  const columns = /INSERT INTO "CronJob" \(([^)]*)\)/
    .exec(insert)![1]
    .split(',')
    .map((c) => c.trim());
  const select = /SELECT (.*) WHERE NOT EXISTS/.exec(insert)![1];
  // Split on commas outside parentheses and quotes
  const values: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const ch of select) {
    if (ch === "'") quoted = !quoted;
    if (!quoted && ch === '(') depth++;
    if (!quoted && ch === ')') depth--;
    if (!quoted && depth === 0 && ch === ',') {
      values.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  expect(values).toHaveLength(columns.length);
  return Object.fromEntries(columns.map((column, i) => [column, values[i]]));
}

describe('the stale job reaper cron migration', () => {
  const sql = readFileSync(`${MIGRATIONS}/${FOLDER}/migration.sql`, 'utf8');
  const code = statements(sql);

  it('sets and resets lock_timeout around one INSERT', () => {
    expect(code[0]).toBe("SET lock_timeout = '5s'");
    expect(code[code.length - 1]).toBe('RESET lock_timeout');
    expect(code).toHaveLength(3);
    expect(code[1].startsWith('INSERT INTO "CronJob"')).toBe(true);
  });

  it('inserts one row named stale-job-reaper, enabled false, target JOB, job_type REAP_STALE_JOBS, next_run_at NULL', () => {
    const row = insertedRow(code[1]);
    expect(row).toMatchObject({
      id: "'builtin-stale-job-reaper'",
      name: "'stale-job-reaper'",
      schedule: "'*/15 * * * *'",
      timezone: "'UTC'",
      enabled: 'false',
      target_type: `'JOB'::"CronJobTargetType"`,
      target_url: 'NULL',
      target_auth: `'NONE'::"CronJobTargetAuth"`,
      target_scope: 'NULL',
      job_type: "'REAP_STALE_JOBS'",
      job_payload: "'{}'::jsonb",
      next_run_at: 'NULL',
    });
  });

  it('guarded by WHERE NOT EXISTS on name', () => {
    expect(code[1]).toMatch(
      /WHERE NOT EXISTS \(SELECT 1 FROM "CronJob" WHERE name = 'stale-job-reaper'\)$/,
    );
  });

  it('no UPDATE, DELETE or ALTER', () => {
    // String literals (the row's description) left out
    const upper = code
      .join(';')
      .replace(/'[^']*'/g, "''")
      .toUpperCase();
    for (const forbidden of ['UPDATE ', 'DELETE', 'ALTER ', 'DROP', 'TRUNCATE', 'CREATE ']) {
      expect(upper).not.toContain(forbidden);
    }
  });

  it('sorts after the Job.token_version migration, whatever comes later', () => {
    const folders = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const previous = '20261114120000_add_job_token_version';
    expect(folders).toContain(previous);
    expect(folders.indexOf(FOLDER)).toBeGreaterThan(folders.indexOf(previous));
  });
});
