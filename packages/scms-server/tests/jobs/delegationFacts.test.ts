/* eslint-disable import/no-extraneous-dependencies */
/**
 * `dbDelegationFacts()`, the database-backed `DelegationFacts` `issueJobCredential`
 * passes to `checkDelegation`. Each fact is read from a row, never from a job's payload: a work
 * version's work, a submission's site and work, a check run's work (through its work version), and
 * the works whose versions keep files under an upload prefix (the version's `cdn` and `cdn_key`).
 *
 * The database is a small in-memory fake answering the lookups by id, and `findMany` on work
 * versions by `cdn`; the prefix match is the loader's own.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  workVersions: [] as Row[],
  submissions: [] as Row[],
  checkRuns: [] as Row[],
}));

const byId = (rows: Row[], where: { id?: string }) =>
  rows.find((row) => row.id === where?.id) ?? null;

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    workVersion: {
      findUnique: async ({ where }: { where: { id: string } }) => byId(db.workVersions, where),
      findMany: async ({ where }: { where: { cdn?: string } }) =>
        db.workVersions.filter((row) => where?.cdn === undefined || row.cdn === where.cdn),
    },
    submission: {
      findUnique: async ({ where }: { where: { id: string } }) => byId(db.submissions, where),
    },
    checkServiceRun: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const run = byId(db.checkRuns, where);
        if (!run) return null;
        const version = byId(db.workVersions, { id: run.work_version_id });
        return { ...run, work_version: version ? { work_id: version.work_id } : null };
      },
    },
  })),
}));

import { dbDelegationFacts } from '../../src/backend/jobs/profiles/index.js';

beforeEach(() => {
  db.workVersions = [
    { id: 'wv-1', work_id: 'work-1', cdn: 'cdn-a', cdn_key: 'abc-uuid' },
    { id: 'wv-2', work_id: 'work-1', cdn: 'cdn-a', cdn_key: 'abc-uuid/v2' },
    { id: 'wv-3', work_id: 'work-2', cdn: 'cdn-a', cdn_key: 'other-uuid' },
    { id: 'wv-4', work_id: 'work-3', cdn: 'cdn-b', cdn_key: 'abc-uuid' },
    { id: 'wv-5', work_id: 'work-4', cdn: 'cdn-a', cdn_key: 'abc_uuid' },
    { id: 'wv-6', work_id: 'work-5', cdn: null, cdn_key: null },
  ];
  db.submissions = [{ id: 'sub-1', site_id: 'site-1', work_id: 'work-1' }];
  db.checkRuns = [{ id: 'run-1', work_version_id: 'wv-3' }];
});

describe('dbDelegationFacts', () => {
  test("a work version's work, or null", async () => {
    const facts = dbDelegationFacts();
    expect(await facts.workOfWorkVersion('wv-1')).toBe('work-1');
    expect(await facts.workOfWorkVersion('missing')).toBeNull();
  });

  test("a submission's site and work, or null", async () => {
    const facts = dbDelegationFacts();
    expect(await facts.submission('sub-1')).toEqual({ siteId: 'site-1', workId: 'work-1' });
    expect(await facts.submission('missing')).toBeNull();
  });

  test("a check run's work through its work version, or null", async () => {
    const facts = dbDelegationFacts();
    expect(await facts.workOfCheckRun('run-1')).toBe('work-2');
    expect(await facts.workOfCheckRun('missing')).toBeNull();
  });

  test('the works with files under an upload prefix, on that cdn only', async () => {
    const facts = dbDelegationFacts();
    // abc-uuid/ holds wv-1's files and wv-2's (abc-uuid/v2); not abc_uuid, not cdn-b
    expect((await facts.worksUnderUploadPrefix('cdn-a', 'abc-uuid/')).sort()).toEqual(['work-1']);
    // a prefix inside a version's files: that version's work
    expect(await facts.worksUnderUploadPrefix('cdn-a', 'abc-uuid/v2/figures/')).toEqual(['work-1']);
    // a prefix holding more than one work's files
    expect((await facts.worksUnderUploadPrefix('cdn-a', 'other-uuid/')).sort()).toEqual(['work-2']);
    expect(await facts.worksUnderUploadPrefix('cdn-a', 'nothing-here/')).toEqual([]);
    expect(await facts.worksUnderUploadPrefix('cdn-c', 'abc-uuid/')).toEqual([]);
  });

  test('a prefix whose key is a strict prefix of another key is not that key', async () => {
    db.workVersions.push({ id: 'wv-7', work_id: 'work-9', cdn: 'cdn-a', cdn_key: 'abc-uuidX' });
    expect(await dbDelegationFacts().worksUnderUploadPrefix('cdn-a', 'abc-uuid/')).toEqual([
      'work-1',
    ]);
  });

  test('a prefix over several works returns each', async () => {
    db.workVersions.push({ id: 'wv-8', work_id: 'work-8', cdn: 'cdn-a', cdn_key: 'shared/a' });
    db.workVersions.push({ id: 'wv-9', work_id: 'work-9', cdn: 'cdn-a', cdn_key: 'shared/b' });
    expect((await dbDelegationFacts().worksUnderUploadPrefix('cdn-a', 'shared/')).sort()).toEqual([
      'work-8',
      'work-9',
    ]);
  });

  test('with a bucket lookup, a version on the same bucket counts whatever its cdn spelling', async () => {
    const BUCKETS: Record<string, string> = {
      'https://prv.scms.test': 'prv',
      'https://prv.scms.test/': 'prv',
      'https://prv-alias.scms.test/': 'prv',
      'https://pub.scms.test': 'pub',
      'https://pub.scms.test/': 'pub',
    };
    const bucketOf = (cdn: string) => BUCKETS[cdn] ?? null;
    db.workVersions = [
      { id: 'wv-a', work_id: 'work-a', cdn: 'https://prv.scms.test', cdn_key: 'k-uuid' },
      { id: 'wv-b', work_id: 'work-b', cdn: 'https://prv-alias.scms.test/', cdn_key: 'k-uuid/v2' },
      { id: 'wv-c', work_id: 'work-c', cdn: 'https://pub.scms.test/', cdn_key: 'k-uuid' },
      { id: 'wv-d', work_id: 'work-d', cdn: 'https://unknown.test/', cdn_key: 'k-uuid' },
    ];
    const facts = dbDelegationFacts({ bucketOf });
    expect(
      (await facts.worksUnderUploadPrefix('https://prv.scms.test/', 'k-uuid/')).sort(),
    ).toEqual(['work-a', 'work-b']);
    expect(await facts.worksUnderUploadPrefix('https://pub.scms.test', 'k-uuid/')).toEqual([
      'work-c',
    ]);
    // A cdn no bucket serves matches only itself, exactly
    expect(await facts.worksUnderUploadPrefix('https://unknown.test/', 'k-uuid/')).toEqual([
      'work-d',
    ]);
    expect(await facts.worksUnderUploadPrefix('https://unknown.test', 'k-uuid/')).toEqual([]);
  });
});
