/* eslint-disable import/no-extraneous-dependencies */
/**
 * The machine placeholders the persona sweep's YAML rows name. Parsing and resolving are
 * pure, so they run here with the unit tests; the rows themselves run in `E2E · scms`.
 */
import { describe, expect, test } from 'vitest';
import {
  USER_PLACEHOLDERS,
  assertJobTokenProfiles,
  hasUserPlaceholder,
  parseMachinePlaceholders,
  placeholdersInSuites,
  resolvePlaceholders,
} from './placeholders';

describe('parseMachinePlaceholders', () => {
  test('parses ${JOB_TOKEN:CONVERTER_TASK} with variant own', () => {
    expect(parseMachinePlaceholders('Bearer ${JOB_TOKEN:CONVERTER_TASK}')).toEqual([
      {
        kind: 'job-token',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${JOB_TOKEN:CONVERTER_TASK}',
      },
    ]);
  });

  test('parses every variant', () => {
    for (const variant of [
      'own',
      'other-job',
      'expired',
      'finished-job',
      'other-key',
      'revoked',
    ] as const) {
      expect(parseMachinePlaceholders(`\${JOB_TOKEN:CHECK:${variant}}`)).toEqual([
        { kind: 'job-token', jobType: 'CHECK', variant, text: `\${JOB_TOKEN:CHECK:${variant}}` },
      ]);
    }
    for (const variant of [
      'own',
      'other-job',
      'expired',
      'finished-job',
      'wrong-aud',
      'other-key',
    ] as const) {
      expect(parseMachinePlaceholders(`\${LEGACY_HANDSHAKE:CONVERTER_TASK:${variant}}`)).toEqual([
        {
          kind: 'legacy-handshake',
          jobType: 'CONVERTER_TASK',
          variant,
          text: `\${LEGACY_HANDSHAKE:CONVERTER_TASK:${variant}}`,
        },
      ]);
    }
  });

  test('unknown variant throws', () => {
    expect(() => parseMachinePlaceholders('${JOB_TOKEN:CHECK:stale}')).toThrow(/variant/);
    expect(() => parseMachinePlaceholders('${LEGACY_HANDSHAKE:CHECK:stale}')).toThrow(/variant/);
  });

  test('revoked is for a job token only (a legacy handshake has no token version)', () => {
    expect(() => parseMachinePlaceholders('${LEGACY_HANDSHAKE:CHECK:revoked}')).toThrow(/revoked/);
  });

  test('wrong-aud is for a legacy handshake only (a job token has no job-type audience)', () => {
    expect(() => parseMachinePlaceholders('${JOB_TOKEN:CHECK:wrong-aud}')).toThrow(/wrong-aud/);
  });

  test('parses ${IDENTITY_TOKEN:<variant>}: a worker identity, no job type', () => {
    for (const variant of [
      'own',
      'wrong-aud',
      'other-email',
      'other-key',
      'expired',
      'unverified',
    ] as const) {
      expect(parseMachinePlaceholders(`Bearer \${IDENTITY_TOKEN:${variant}}`)).toEqual([
        { kind: 'identity-token', variant, text: `\${IDENTITY_TOKEN:${variant}}` },
      ]);
    }
    expect(() => parseMachinePlaceholders('${IDENTITY_TOKEN:revoked}')).toThrow(/variant/);
    expect(() => parseMachinePlaceholders('${IDENTITY_TOKEN:own:more}')).toThrow(/unexpected/);
  });

  test('parses ${CRON_TOKEN:POST:/v1/loopback} keeping the path whole', () => {
    expect(parseMachinePlaceholders('Bearer ${CRON_TOKEN:POST:/v1/loopback}')).toEqual([
      {
        kind: 'cron-token',
        method: 'POST',
        path: '/v1/loopback',
        text: '${CRON_TOKEN:POST:/v1/loopback}',
      },
    ]);
    expect(
      parseMachinePlaceholders('${LEGACY_CRON_TOKEN:POST:/v1/jobs/promote-scheduled}'),
    ).toEqual([
      {
        kind: 'legacy-cron-token',
        method: 'POST',
        path: '/v1/jobs/promote-scheduled',
        text: '${LEGACY_CRON_TOKEN:POST:/v1/jobs/promote-scheduled}',
      },
    ]);
  });

  test('a cron placeholder needs a method and an absolute path', () => {
    expect(() => parseMachinePlaceholders('${CRON_TOKEN:/v1/loopback}')).toThrow();
    expect(() => parseMachinePlaceholders('${CRON_TOKEN:FETCH:/v1/loopback}')).toThrow(/method/);
    expect(() => parseMachinePlaceholders('${CRON_TOKEN:POST:v1/loopback}')).toThrow(/path/);
  });

  test('parses ${QUEUE_STAMP:CONVERTER_TASK}', () => {
    expect(parseMachinePlaceholders('Bearer ${QUEUE_STAMP:CONVERTER_TASK}')).toEqual([
      { kind: 'queue-stamp', jobType: 'CONVERTER_TASK', text: '${QUEUE_STAMP:CONVERTER_TASK}' },
    ]);
    expect(() => parseMachinePlaceholders('${QUEUE_STAMP:CONVERTER_TASK:own}')).toThrow();
  });

  test('parses URL placeholders', () => {
    const url =
      '/v1/works/${WORK_ID:CONVERTER_TASK}/versions/${WORK_VERSION_ID:CONVERTER_TASK}/files';
    expect(parseMachinePlaceholders(url)).toEqual([
      {
        kind: 'id',
        field: 'WORK_ID',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${WORK_ID:CONVERTER_TASK}',
      },
      {
        kind: 'id',
        field: 'WORK_VERSION_ID',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${WORK_VERSION_ID:CONVERTER_TASK}',
      },
    ]);
    for (const field of ['JOB_ID', 'SITE_NAME', 'SUBMISSION_ID'] as const) {
      expect(parseMachinePlaceholders(`\${${field}:CHECK}`)).toMatchObject([
        { kind: 'id', field, jobType: 'CHECK', variant: 'own' },
      ]);
    }
  });

  test('JOB_ID also names the other and the finished job', () => {
    expect(parseMachinePlaceholders('/v1/jobs/${JOB_ID:CHECK:finished-job}')).toEqual([
      {
        kind: 'id',
        field: 'JOB_ID',
        jobType: 'CHECK',
        variant: 'finished-job',
        text: '${JOB_ID:CHECK:finished-job}',
      },
    ]);
    expect(parseMachinePlaceholders('${JOB_ID:CHECK:other-job}')).toMatchObject([
      { variant: 'other-job' },
    ]);
    expect(parseMachinePlaceholders('${JOB_ID:CHECK:revoked}')).toMatchObject([
      { variant: 'revoked' },
    ]);
    expect(() => parseMachinePlaceholders('${JOB_ID:CHECK:expired}')).toThrow(/variant/);
    expect(() => parseMachinePlaceholders('${WORK_ID:CHECK:finished-job}')).toThrow(/variant/);
  });

  test("EXCHANGE_NONCE names a job's dispatch nonce, for the own, other, finished or revoked job", () => {
    expect(parseMachinePlaceholders('${EXCHANGE_NONCE:CONVERTER_TASK}')).toEqual([
      {
        kind: 'id',
        field: 'EXCHANGE_NONCE',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${EXCHANGE_NONCE:CONVERTER_TASK}',
      },
    ]);
    for (const variant of ['other-job', 'finished-job', 'revoked'] as const) {
      expect(
        parseMachinePlaceholders(`\${EXCHANGE_NONCE:CONVERTER_TASK:${variant}}`),
      ).toMatchObject([{ field: 'EXCHANGE_NONCE', variant }]);
    }
    expect(() => parseMachinePlaceholders('${EXCHANGE_NONCE:CONVERTER_TASK:expired}')).toThrow(
      /variant/,
    );
  });

  test("CDN and CDN_KEY name the linked version's storage; work ids take other-job", () => {
    expect(parseMachinePlaceholders('${CDN:CONVERTER_TASK} ${CDN_KEY:CONVERTER_TASK}')).toEqual([
      {
        kind: 'id',
        field: 'CDN',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${CDN:CONVERTER_TASK}',
      },
      {
        kind: 'id',
        field: 'CDN_KEY',
        jobType: 'CONVERTER_TASK',
        variant: 'own',
        text: '${CDN_KEY:CONVERTER_TASK}',
      },
    ]);
    for (const field of ['WORK_ID', 'WORK_VERSION_ID', 'CDN', 'CDN_KEY'] as const) {
      expect(parseMachinePlaceholders(`\${${field}:CONVERTER_TASK:other-job}`)).toMatchObject([
        { kind: 'id', field, variant: 'other-job' },
      ]);
      expect(() => parseMachinePlaceholders(`\${${field}:CONVERTER_TASK:revoked}`)).toThrow(
        /variant/,
      );
    }
    expect(() => parseMachinePlaceholders('${SITE_NAME:CHECK:other-job}')).toThrow(/variant/);
  });

  test("RUN_ID names the linked version's check run, the own job's or the other job's", () => {
    expect(parseMachinePlaceholders('${RUN_ID:TEST_RUN_JOB}')).toEqual([
      {
        kind: 'id',
        field: 'RUN_ID',
        jobType: 'TEST_RUN_JOB',
        variant: 'own',
        text: '${RUN_ID:TEST_RUN_JOB}',
      },
    ]);
    expect(parseMachinePlaceholders('${RUN_ID:TEST_RUN_JOB:other-job}')).toMatchObject([
      { kind: 'id', field: 'RUN_ID', variant: 'other-job' },
    ]);
    expect(() => parseMachinePlaceholders('${RUN_ID:TEST_RUN_JOB:finished-job}')).toThrow(
      /variant/,
    );
  });

  test('unknown field throws', () => {
    expect(() => parseMachinePlaceholders('${WORKSPACE_ID:CONVERTER_TASK}')).toThrow(
      /WORKSPACE_ID/,
    );
    expect(() => parseMachinePlaceholders('${JOB_TOKEN:}')).toThrow();
    expect(() => parseMachinePlaceholders('${JOB_TOKEN:converter_task}')).toThrow(/job type/);
  });

  test('leaves ${TOKEN}, ${PENDING_TOKEN}, ${DISABLED_TOKEN} alone', () => {
    expect(USER_PLACEHOLDERS).toEqual(['${TOKEN}', '${PENDING_TOKEN}', '${DISABLED_TOKEN}']);
    for (const user of USER_PLACEHOLDERS) {
      expect(parseMachinePlaceholders(`Bearer ${user}`)).toEqual([]);
      expect(hasUserPlaceholder(`Bearer ${user}`)).toBe(true);
    }
    expect(parseMachinePlaceholders('Bearer ${API_TOKEN}')).toEqual([]);
    expect(hasUserPlaceholder('Bearer ${API_TOKEN}')).toBe(true);
    expect(parseMachinePlaceholders('/v1/sites/science/works/does-not-exist')).toEqual([]);
    expect(hasUserPlaceholder('Bearer ${JOB_TOKEN:CHECK}')).toBe(false);
    expect(hasUserPlaceholder('Bearer ${QUEUE_STAMP:CHECK}')).toBe(false);
  });

  test('finds several placeholders in one string, in order', () => {
    expect(
      parseMachinePlaceholders('${JOB_ID:CHECK} and ${JOB_TOKEN:CHECK} and ${TOKEN}').map(
        (p) => p.text,
      ),
    ).toEqual(['${JOB_ID:CHECK}', '${JOB_TOKEN:CHECK}']);
  });
});

describe('placeholdersInSuites', () => {
  test('collects every machine placeholder in every string of every suite, once each', () => {
    const files = [
      {
        data: {
          title: 'a',
          headers: { Authorization: 'Bearer ${TOKEN}' },
          cases: [
            {
              title: 'group',
              headers: { Authorization: 'Bearer ${JOB_TOKEN:CHECK}' },
              cases: [{ url: '/v1/jobs/${JOB_ID:CHECK}', status: 401 }],
            },
            { url: '/v1/jobs/${JOB_ID:CHECK}', status: 401 },
          ],
        },
      },
      {
        data: {
          title: 'b',
          cases: [{ headers: { Authorization: 'Bearer ${QUEUE_STAMP:CHECK}' }, url: '/v1' }],
        },
      },
    ];
    expect(
      placeholdersInSuites(files)
        .map((p) => p.text)
        .sort(),
    ).toEqual(['${JOB_ID:CHECK}', '${JOB_TOKEN:CHECK}', '${QUEUE_STAMP:CHECK}']);
  });

  test('an unknown placeholder anywhere in a suite throws', () => {
    expect(() =>
      placeholdersInSuites([{ data: { cases: [{ url: '/v1/${NOPE:CHECK}' }] } }]),
    ).toThrow(/NOPE/);
  });
});

describe('resolvePlaceholders', () => {
  test('resolvePlaceholders replaces every occurrence and fails on an unresolved one', () => {
    const values = new Map([
      ['${JOB_ID:CHECK}', 'job-1'],
      ['${JOB_TOKEN:CHECK}', 'tok'],
    ]);
    expect(resolvePlaceholders('/v1/jobs/${JOB_ID:CHECK}/x/${JOB_ID:CHECK}', values)).toBe(
      '/v1/jobs/job-1/x/job-1',
    );
    expect(resolvePlaceholders('Bearer ${JOB_TOKEN:CHECK}', values)).toBe('Bearer tok');
    expect(() => resolvePlaceholders('Bearer ${JOB_TOKEN:CHECK:expired}', values)).toThrow(
      /\$\{JOB_TOKEN:CHECK:expired\}/,
    );
  });

  test('leaves user placeholders and plain text as they are', () => {
    expect(resolvePlaceholders('Bearer ${TOKEN}', new Map())).toBe('Bearer ${TOKEN}');
    expect(resolvePlaceholders('/v1/my/user', new Map())).toBe('/v1/my/user');
  });
});

describe('assertJobTokenProfiles', () => {
  test('a ${JOB_TOKEN:<TYPE>} for a type with no profile throws; other kinds need none', () => {
    const placeholders = parseMachinePlaceholders(
      '${JOB_TOKEN:CHECK} ${LEGACY_HANDSHAKE:IN_PROCESS} ${QUEUE_STAMP:IN_PROCESS}',
    );
    expect(() => assertJobTokenProfiles(placeholders, new Set(['CHECK']))).not.toThrow();
    expect(() =>
      assertJobTokenProfiles(
        parseMachinePlaceholders('${JOB_TOKEN:IN_PROCESS}'),
        new Set(['CHECK']),
      ),
    ).toThrow(/IN_PROCESS/);
  });
});
