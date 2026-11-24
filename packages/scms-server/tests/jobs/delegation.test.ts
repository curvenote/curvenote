/**
 * Delegation can only narrow. A job token may carry a detail only when the user who
 * invoked the job holds the scope that detail stands for, on the job's work or site, through
 * `authorize`: no bypass for a system admin, nothing for the service account.
 *
 * Each detail must also belong to that work or site. The
 * caller passes facts loaded from the database (`DelegationFacts`; here `memoryDelegationFacts`),
 * an unknown detail type fails closed, a profile that cannot build its details (an unsafe upload
 * prefix) is a refusal rather than a throw, and a raw role-held `work:` / `site:` scope (an `all`
 * grant from a system or custom role) delegates nothing.
 */
import { describe, expect, it } from 'vitest';
import type { AuthorizationDetail, ProfileJob, TokenProfile } from '@curvenote/scms-core';
import { principalForUser } from '../../src/backend/authz/index.js';
import {
  CORE_TOKEN_PROFILES,
  DELEGATED_FROM,
  checkDelegation,
} from '../../src/backend/jobs/profiles/index.js';
import {
  FIXTURE_SITES,
  FIXTURE_WORKS,
  makeUser,
  memoryDelegationFacts,
  users,
} from '../../src/testing/index.js';

const WORK = FIXTURE_WORKS.mine.id;
const OTHER_WORK = FIXTURE_WORKS.other.id;
const SITE = FIXTURE_SITES.science.id;
const OTHER_SITE = FIXTURE_SITES.other.id;

const JOB: ProfileJob = {
  id: 'job-1',
  type: 'CONVERTER_TASK',
  invokedBy: 'user-1',
  workId: WORK,
  siteId: SITE,
  workVersionId: 'wv-1',
  submissionId: 'sub-1',
  upload: { cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/' },
  runId: 'run-1',
};

/** The database as the job sees it: wv-1, sub-1, run-1 and the abc-uuid key are on WORK / SITE. */
const facts = memoryDelegationFacts({
  workVersions: { 'wv-1': WORK, 'wv-other': OTHER_WORK },
  submissions: {
    'sub-1': { siteId: SITE, workId: WORK },
    'sub-other-site': { siteId: OTHER_SITE, workId: OTHER_WORK },
  },
  checkRuns: { 'run-1': WORK, 'run-other': OTHER_WORK },
  uploads: [
    { cdn: 'tmp.scms.test', cdnKey: 'abc-uuid', workId: WORK },
    { cdn: 'tmp.scms.test', cdnKey: 'other-uuid', workId: OTHER_WORK },
  ],
});

const profile = (type: string, details: TokenProfile['details']): TokenProfile => ({
  jobType: type,
  client: 'test-worker-service',
  ttlSeconds: 3600,
  renewable: false,
  details,
});

const jobOnly = profile('TEST_JOB_ONLY', (job) => [
  { type: 'job', id: job.id, actions: ['update'] },
]);
const submissionProfile = profile('TEST_SUBMISSION', (job) => [
  { type: 'job', id: job.id, actions: ['update'] },
  { type: 'submission', id: job.submissionId!, actions: ['status:write'], states: ['DEPOSITED'] },
]);
const checkRunProfile = profile('TEST_CHECK_RUN', (job) => [
  { type: 'job', id: job.id, actions: ['update'] },
  { type: 'check_run', id: job.runId!, actions: ['pdf-stored:write'] },
]);
const fixed = (type: string, details: AuthorizationDetail[]) => profile(type, () => details);

const as = (user: Parameters<typeof principalForUser>[0]) => principalForUser(user);
const converter = CORE_TOKEN_PROFILES.CONVERTER_TASK;
const check = (
  user: Parameters<typeof principalForUser>[0],
  p: TokenProfile,
  job: ProfileJob = JOB,
) => checkDelegation(as(user), p, job, facts);

describe('the delegation table', () => {
  it('DELEGATED_FROM is the table in the spec', () => {
    expect(DELEGATED_FROM).toEqual({
      job: null,
      work_version: { anyOf: [{ scope: 'work:update', on: 'work' }] },
      upload: { anyOf: [{ scope: 'work:update', on: 'work' }] },
      submission: {
        anyOf: [
          { scope: 'work:submissions:update', on: 'work' },
          { scope: 'site:submissions:update', on: 'site' },
        ],
      },
      check_run: { anyOf: [{ scope: 'work:checks:dispatch', on: 'work' }] },
      endpoint: { anyOf: [] },
    });
  });

  it('a job with no work id delegates no work-bound detail', async () => {
    expect((await check(users.workOwner(), converter, { ...JOB, workId: undefined })).allowed).toBe(
      false,
    );
  });
});

describe('checkDelegation', () => {
  it('a work owner may delegate CONVERTER_TASK', async () => {
    expect((await check(users.workOwner(), converter)).allowed).toBe(true);
  });

  it('a work viewer may not (needs work:update)', async () => {
    const decision = await check(users.workViewer(), converter);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('work:update');
  });

  it('a work owner of another work may not', async () => {
    expect((await check(users.workOwner(FIXTURE_WORKS.other), converter)).allowed).toBe(false);
  });

  it('a work contributor may delegate a check_run grant', async () => {
    expect((await check(users.workContributor(), checkRunProfile)).allowed).toBe(true);
    expect((await check(users.workViewer(), checkRunProfile)).allowed).toBe(false);
  });

  it('a submission grant is met by work:submissions:update on the work or by site:submissions:update on the site', async () => {
    expect((await check(users.workOwner(), submissionProfile)).allowed).toBe(true);
    expect((await check(users.siteAdmin(), submissionProfile)).allowed).toBe(true);
    const member = await check(users.siteMember(), submissionProfile);
    expect(member.allowed).toBe(false);
    expect(member.reason).toContain('work:submissions:update');
    expect((await check(users.siteAdmin(FIXTURE_SITES.other), submissionProfile)).allowed).toBe(
      false,
    );
  });

  it('a job-only profile delegates for anyone', async () => {
    for (const user of [users.user(), users.workViewer(), users.serviceAccount()]) {
      expect((await check(user, jobOnly)).allowed).toBe(true);
    }
  });

  it('a system admin with no role is refused: no bypass', async () => {
    expect((await check(users.systemAdmin(), converter)).allowed).toBe(false);
  });

  it('the service account is refused', async () => {
    expect((await check(users.serviceAccount(), converter)).allowed).toBe(false);
    expect((await check(users.serviceAccount(), submissionProfile)).allowed).toBe(false);
  });

  it('an endpoint detail is never delegable', async () => {
    const endpointProfile = fixed('TEST_ENDPOINT', [
      { type: 'endpoint', method: 'POST', path: '/v1/x', actions: ['invoke'] },
    ]);
    expect((await check(users.customRole(['work:update']), endpointProfile)).allowed).toBe(false);
  });
});

describe('each detail belongs to the job’s work or site', () => {
  it('a work version of another work is refused, even for the owner of the job’s work', async () => {
    const decision = await check(users.workOwner(), converter, {
      ...JOB,
      workVersionId: 'wv-other',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('wv-other');
  });

  it('a work version the database does not know is refused', async () => {
    expect(
      (await check(users.workOwner(), converter, { ...JOB, workVersionId: 'wv-missing' })).allowed,
    ).toBe(false);
  });

  it('an upload prefix of another work’s files is refused', async () => {
    const decision = await check(users.workOwner(), converter, {
      ...JOB,
      upload: { cdn: 'tmp.scms.test', keyPrefix: 'other-uuid/' },
    });
    expect(decision.allowed).toBe(false);
  });

  it('an upload prefix over many works’ files (a bucket-wide prefix) is refused', async () => {
    for (const keyPrefix of ['works/', 'abc', 'abc-uuid/../']) {
      const decision = await check(users.workOwner(), converter, {
        ...JOB,
        upload: { cdn: 'tmp.scms.test', keyPrefix },
      });
      expect(decision.allowed, keyPrefix).toBe(false);
    }
    const bucket = memoryDelegationFacts({
      uploads: [
        { cdn: 'tmp.scms.test', cdnKey: 'w/abc-uuid', workId: WORK },
        { cdn: 'tmp.scms.test', cdnKey: 'w/other-uuid', workId: OTHER_WORK },
      ],
    });
    const wide = await checkDelegation(
      as(users.workOwner()),
      converter,
      { ...JOB, workVersionId: undefined, upload: { cdn: 'tmp.scms.test', keyPrefix: 'w/' } },
      bucket,
    );
    expect(wide.allowed).toBe(false);
  });

  it('an upload prefix inside the job’s work files is allowed', async () => {
    const decision = await check(users.workOwner(), converter, {
      ...JOB,
      upload: { cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/files/' },
    });
    expect(decision.allowed).toBe(true);
  });

  it('an upload prefix nobody uses is refused', async () => {
    expect(
      (
        await check(users.workOwner(), converter, {
          ...JOB,
          upload: { cdn: 'tmp.scms.test', keyPrefix: 'fresh-uuid/' },
        })
      ).allowed,
    ).toBe(false);
  });

  it('a submission on another site is refused, even for an admin of the job’s site', async () => {
    const decision = await check(users.siteAdmin(), submissionProfile, {
      ...JOB,
      submissionId: 'sub-other-site',
    });
    expect(decision.allowed).toBe(false);
  });

  it('a check run on another work is refused', async () => {
    expect(
      (await check(users.workContributor(), checkRunProfile, { ...JOB, runId: 'run-other' }))
        .allowed,
    ).toBe(false);
  });

  it('a job detail naming another job is refused', async () => {
    const p = fixed('TEST_OTHER_JOB', [{ type: 'job', id: 'job-2', actions: ['update'] }]);
    expect((await check(users.workOwner(), p)).allowed).toBe(false);
  });

  it('an unknown detail type fails closed', async () => {
    for (const type of ['site', 'admin', '__proto__', 'constructor']) {
      const p = fixed('TEST_UNKNOWN', [
        { type, id: WORK, actions: ['update'] } as unknown as AuthorizationDetail,
      ]);
      expect((await check(users.workOwner(), p)).allowed, type).toBe(false);
    }
  });

  it('an unsafe upload prefix is a refusal, not a throw', async () => {
    const decision = checkDelegation(
      as(users.workOwner()),
      converter,
      { ...JOB, upload: { cdn: 'tmp.scms.test', keyPrefix: 'a/../b' } },
      facts,
    );
    await expect(decision).resolves.toMatchObject({ allowed: false });
  });

  it('a raw work: or site: scope held through a custom or system role delegates nothing', async () => {
    const holders = [
      users.customRole(['work:update', 'work:submissions:update', 'work:checks:dispatch']),
      makeUser({ system_scopes: ['work:list', 'work:update', 'site:submissions:update'] }),
    ];
    for (const user of holders) {
      expect((await check(user, converter)).allowed).toBe(false);
      expect((await check(user, submissionProfile)).allowed).toBe(false);
      expect((await check(user, checkRunProfile)).allowed).toBe(false);
    }
  });
});
