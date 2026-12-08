/**
 * The token profiles. Each job type that hands work to another process declares the
 * whole of what its worker may do; core declares CONVERTER_TASK and CHECK, an extension declares
 * its own through `getJobs` (`JobRegistration.tokenProfile`). Every other job type runs inside the
 * SCMS and gets no job token.
 *
 * Extensions here are made up (`test-site` style).
 */
import { describe, expect, it } from 'vitest';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import type {
  JobRegistration,
  ProfileJob,
  ServerExtension,
  TokenProfile,
} from '@curvenote/scms-core';
import {
  CORE_TOKEN_PROFILES,
  IN_PROCESS_CORE_JOB_TYPES,
  getTokenProfiles,
  normalizeUploadPrefix,
  profileFor,
} from '../../src/backend/jobs/profiles/index.js';
import { getHandlers } from '../../src/backend/jobs/handlers/index.js';
import { registerExtensionJobs } from '../../src/modules/extensions/jobs.js';
import { MAX_JOB_TOKEN_LIFETIME_SECONDS } from '../../src/backend/machine-tokens/index.js';

const handler: JobRegistration['handler'] = async () => undefined;

const workerProfile = (jobType: string, overrides: Partial<TokenProfile> = {}): TokenProfile => ({
  jobType,
  client: 'test-worker-service',
  ttlSeconds: 3600,
  renewable: false,
  details: (job) => [{ type: 'job', id: job.id, actions: ['update'] }],
  ...overrides,
});

const TEST_EXTENSION_JOBS: JobRegistration[] = [
  { jobType: 'TEST_WORKER', handler, tokenProfile: workerProfile('TEST_WORKER') },
  { jobType: 'TEST_IN_PROCESS', handler },
];

const JOB: ProfileJob = { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-1' };

describe('core token profiles', () => {
  it('CONVERTER_TASK gives job update, both work-version actions and stage+commit under the normalized prefix', () => {
    const profile = CORE_TOKEN_PROFILES.CONVERTER_TASK;
    expect(profile).toMatchObject({
      jobType: 'CONVERTER_TASK',
      client: 'task-converter',
      ttlSeconds: 3600,
      renewable: true,
    });
    expect(
      profile.details({
        ...JOB,
        workVersionId: 'wv-1',
        upload: { cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid' },
      }),
    ).toEqual([
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'work_version', id: 'wv-1', actions: ['files:write', 'contains:write'] },
      {
        type: 'upload',
        cdn: 'tmp.scms.test',
        key_prefix: 'abc-uuid/',
        actions: ['stage', 'commit'],
      },
    ]);
  });

  it('CONVERTER_TASK without a work version or upload gives only job update', () => {
    expect(CORE_TOKEN_PROFILES.CONVERTER_TASK.details(JOB)).toEqual([
      { type: 'job', id: 'job-1', actions: ['update'] },
    ]);
  });

  it("normalizeUploadPrefix refuses '', '/x', 'a/../b', 'a//b', 'a/./b'", () => {
    for (const prefix of ['', '/x', 'a/../b', 'a//b', 'a/./b']) {
      expect(() => normalizeUploadPrefix(prefix), prefix).toThrow();
    }
  });

  it('normalizeUploadPrefix adds the trailing slash once', () => {
    expect(normalizeUploadPrefix('abc-uuid')).toBe('abc-uuid/');
    expect(normalizeUploadPrefix('abc-uuid/')).toBe('abc-uuid/');
    expect(normalizeUploadPrefix('a/b')).toBe('a/b/');
  });

  it('CHECK gives job update only', () => {
    const profile = CORE_TOKEN_PROFILES.CHECK;
    expect(profile).toMatchObject({
      jobType: 'CHECK',
      client: 'check-worker',
      ttlSeconds: 3600,
      renewable: false,
    });
    expect(
      profile.details({ ...JOB, type: 'CHECK', workVersionId: 'wv-1', runId: 'run-1' }),
    ).toEqual([{ type: 'job', id: 'job-1', actions: ['update'] }]);
  });

  it('IN_PROCESS_CORE_JOB_TYPES are the core types that run inside the SCMS', () => {
    expect([...IN_PROCESS_CORE_JOB_TYPES].sort()).toEqual(
      [
        'CLI_CHECK',
        // The link metadata cache's fetches, queued by register-works
        'FETCH_LINK_METADATA',
        'JOB_FAILED_DEFAULT',
        'LOOPBACK',
        'PEER_DELIVER',
        'PEER_FETCH_FILES',
        'PEER_STATUS',
        'PEER_SUBMIT',
        'PUBLISH',
        // The stale job reaper runs inside the SCMS, from a cron JOB row
        'REAP_STALE_JOBS',
        'UNPUBLISH',
      ].sort(),
    );
  });
});

describe('the profile registry', () => {
  it('getTokenProfiles merges extension profiles over the core ones', () => {
    const profiles = getTokenProfiles(TEST_EXTENSION_JOBS);
    expect([...profiles.keys()].sort()).toEqual(['CHECK', 'CONVERTER_TASK', 'TEST_WORKER']);
    expect(profiles.get('TEST_WORKER')).toBe(TEST_EXTENSION_JOBS[0].tokenProfile);
    expect(getTokenProfiles([]).size).toBe(2);
  });

  it('a duplicate job type, an extension overriding a core type, a jobType mismatch, an endpoint detail are refused', () => {
    const cases: JobRegistration[][] = [
      [
        { jobType: 'TEST_WORKER', handler, tokenProfile: workerProfile('TEST_WORKER') },
        { jobType: 'TEST_WORKER', handler, tokenProfile: workerProfile('TEST_WORKER') },
      ],
      [{ jobType: 'CHECK', handler, tokenProfile: workerProfile('CHECK') }],
      [{ jobType: 'TEST_WORKER', handler, tokenProfile: workerProfile('OTHER_WORKER') }],
      [
        {
          jobType: 'TEST_WORKER',
          handler,
          tokenProfile: workerProfile('TEST_WORKER', {
            details: () => [
              { type: 'endpoint', method: 'POST', path: '/v1/x', actions: ['invoke'] },
            ],
          }),
        },
      ],
    ];
    for (const jobs of cases) expect(() => getTokenProfiles(jobs)).toThrow();
  });

  it('a profile longer than MAX_JOB_TOKEN_LIFETIME_SECONDS is refused', () => {
    expect(() =>
      getTokenProfiles([
        {
          jobType: 'TEST_WORKER',
          handler,
          tokenProfile: workerProfile('TEST_WORKER', {
            ttlSeconds: MAX_JOB_TOKEN_LIFETIME_SECONDS + 1,
          }),
        },
      ]),
    ).toThrow();
  });

  it('maxTotalSeconds below ttlSeconds or above 30 days is refused', () => {
    for (const maxTotalSeconds of [3599, 30 * 86_400 + 1, 1.5, 0]) {
      expect(
        () =>
          getTokenProfiles([
            {
              jobType: 'TEST_WORKER',
              handler,
              tokenProfile: workerProfile('TEST_WORKER', { ttlSeconds: 3600, maxTotalSeconds }),
            },
          ]),
        String(maxTotalSeconds),
      ).toThrow();
    }
    expect(() =>
      getTokenProfiles([
        {
          jobType: 'TEST_WORKER',
          handler,
          tokenProfile: workerProfile('TEST_WORKER', { maxTotalSeconds: 30 * 86_400 }),
        },
      ]),
    ).not.toThrow();
  });

  it('profileFor an in-process type is null (PUBLISH, LOOPBACK)', () => {
    expect(profileFor(KnownJobTypes.PUBLISH, TEST_EXTENSION_JOBS)).toBeNull();
    expect(profileFor(KnownJobTypes.LOOPBACK, TEST_EXTENSION_JOBS)).toBeNull();
    expect(profileFor('TEST_IN_PROCESS', TEST_EXTENSION_JOBS)).toBeNull();
    expect(profileFor('NO_SUCH_TYPE', TEST_EXTENSION_JOBS)).toBeNull();
    expect(profileFor('CONVERTER_TASK', TEST_EXTENSION_JOBS)).toBe(
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    expect(profileFor('TEST_WORKER', TEST_EXTENSION_JOBS)?.client).toBe('test-worker-service');
  });

  it('every job type with a handler is classified', () => {
    const extensions = [
      { id: 'test-site', getJobs: () => TEST_EXTENSION_JOBS },
    ] as unknown as ServerExtension[];
    const extensionJobs = registerExtensionJobs(extensions);
    const classified = new Set([
      ...Object.keys(CORE_TOKEN_PROFILES),
      ...IN_PROCESS_CORE_JOB_TYPES,
      ...extensionJobs.map((job) => job.jobType),
    ]);
    const handled = Object.keys(getHandlers(extensionJobs));
    expect(handled.filter((type) => !classified.has(type))).toEqual([]);
    // Core: each type is either a worker (profile) or in-process, never both.
    for (const type of Object.values(KnownJobTypes)) {
      const worker = type in CORE_TOKEN_PROFILES;
      expect(worker !== IN_PROCESS_CORE_JOB_TYPES.includes(type), type).toBe(true);
    }
  });

  it('no TTL exceeds MAX_JOB_TOKEN_LIFETIME_SECONDS', () => {
    for (const profile of getTokenProfiles(TEST_EXTENSION_JOBS).values()) {
      expect(profile.ttlSeconds).toBeGreaterThan(0);
      expect(profile.ttlSeconds).toBeLessThanOrEqual(MAX_JOB_TOKEN_LIFETIME_SECONDS);
    }
  });
});
