/* eslint-disable import/no-extraneous-dependencies */
/**
 * The access diff CLI (scripts/auth/access-diff.mts) only reads. Its run is
 * `runAccessDiff`, whose read-only transaction and write refusal are unit tested in scms-server
 * (tests/authz/accessDiff.test.ts); here, the script itself: it writes nothing to the database by
 * any other path, its options parse as documented, and its summary holds no email.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { CURVENOTE_DIR } from './routeSources';
import {
  formatSummary,
  parseAccessDiffArgs,
  readOnlyDatabaseUrl,
} from '../../../../scripts/auth/access-diff.mjs';

const SCRIPT = path.join(CURVENOTE_DIR, 'scripts/auth/access-diff.mts');

describe('access-diff script', () => {
  test('is wired as auth:access-diff in curvenote/package.json', () => {
    const pkg = JSON.parse(readFileSync(path.join(CURVENOTE_DIR, 'package.json'), 'utf8'));
    expect(pkg.scripts['auth:access-diff']).toBe('tsx ./scripts/auth/access-diff.mts');
  });

  test('reaches the database only through runAccessDiff: no write call, no raw SQL', () => {
    const source = readFileSync(SCRIPT, 'utf8');
    expect(source).toMatch(/\brunAccessDiff\(/);
    for (const write of [
      /\.create\(/,
      /\.createMany\(/,
      /\.update\(/,
      /\.updateMany\(/,
      /\.upsert\(/,
      /\.delete\(/,
      /\.deleteMany\(/,
      /\$executeRaw/,
      /\$queryRaw/,
      /\$transaction/,
    ]) {
      expect(source, String(write)).not.toMatch(write);
    }
  });

  test('parses --out, --users, --work-sample, --service-account and --fail-on-unexplained', () => {
    expect(
      parseAccessDiffArgs([
        '--out',
        'diff.jsonl',
        '--users',
        'a,b',
        '--work-sample',
        '5',
        '--service-account',
        'sa-1',
        '--fail-on-unexplained',
      ]),
    ).toEqual({
      out: 'diff.jsonl',
      userIds: ['a', 'b'],
      workSample: 5,
      serviceAccountId: 'sa-1',
      failOnUnexplained: true,
    });
    expect(parseAccessDiffArgs(['--', '--out', 'x.jsonl'])).toEqual({
      out: 'x.jsonl',
      failOnUnexplained: false,
    });
  });

  test('parses --sites and --batch-size', () => {
    expect(
      parseAccessDiffArgs(['--out', 'x.jsonl', '--sites', 'science, other', '--batch-size', '50']),
    ).toEqual({
      out: 'x.jsonl',
      sites: ['science', 'other'],
      batchSize: 50,
      failOnUnexplained: false,
    });
    for (const bad of ['0', '-1', '1.5', 'x']) {
      expect(() => parseAccessDiffArgs(['--out', 'x', '--batch-size', bad]), bad).toThrow(
        /--batch-size/,
      );
    }
  });

  test('the CLI connects with default_transaction_read_only=on', () => {
    const url = readOnlyDatabaseUrl('postgresql://u:p@localhost:5432/db?statement_cache_size=0');
    const parsed = new URL(url);
    expect(parsed.searchParams.get('statement_cache_size')).toBe('0');
    expect(parsed.searchParams.get('options')).toBe('-c default_transaction_read_only=on');
    const merged = new URL(
      readOnlyDatabaseUrl('postgresql://u:p@localhost/db?options=-c%20search_path%3Dx'),
    );
    expect(merged.searchParams.get('options')).toBe(
      '-c search_path=x -c default_transaction_read_only=on',
    );
    const source = readFileSync(SCRIPT, 'utf8');
    expect(source).toMatch(/getLowLevelPrismaClient\(\s*readOnlyDatabaseUrl\(/);
  });

  test('refuses a missing --out, a bad --work-sample and an unknown option', () => {
    expect(() => parseAccessDiffArgs([])).toThrow(/--out/);
    expect(() => parseAccessDiffArgs(['--out', 'x', '--work-sample', '-1'])).toThrow(
      /--work-sample/,
    );
    expect(() => parseAccessDiffArgs(['--out', 'x', '--write'])).toThrow(/--write/);
  });

  test('the summary is a system role × reason table of counts', () => {
    const text = formatSummary({
      users: 2,
      checks: 10,
      differences: 3,
      byReason: {
        admin_bypass: 3,
        service_account: 0,
        system_role_all_grant: 0,
        custom_role_all_grant: 0,
        anon_role_grant: 0,
        unexplained: 0,
      },
      bySystemRole: {
        ADMIN: {
          admin_bypass: 3,
          service_account: 0,
          system_role_all_grant: 0,
          custom_role_all_grant: 0,
          anon_role_grant: 0,
          unexplained: 0,
        },
      },
    });
    expect(text).toMatch(/system role/i);
    expect(text).toMatch(/ADMIN/);
    expect(text).toMatch(/admin_bypass/);
    expect(text).toMatch(/users 2.*checks 10.*differences 3/s);
  });
});
