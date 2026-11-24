/* eslint-disable import/no-extraneous-dependencies */
/**
 * The values the persona sweep puts in place of each machine placeholder. Every token is
 * minted by the SCMS's own minters and checked here with the real verifiers, with the shared test
 * keys (`@curvenote/scms-server/testing`); in `E2E · scms` the same function mints with the SCMS
 * test config's keys.
 */
import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import type { TokenProfile } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import {
  CORE_TOKEN_PROFILES,
  verifyCronToken,
  verifyHandshakeToken,
  identityKeySourceFor,
  platformIdentityConfig,
  verifyPlatformIdentityToken,
  verifyQueueStamp,
} from '@curvenote/scms-server';
import {
  TEST_IDENTITY_ISSUER,
  TEST_SECRETS,
  testExchangeNonce,
  identityConfig,
  jobRow,
  machine,
  memoryJobLookup,
  testConfig,
  verifyJobToken,
} from '@curvenote/scms-server/testing';
import { parseMachinePlaceholders } from './placeholders';
import {
  fixtureJobTypes,
  fixtureTokenDetails,
  isMintedWhenUsed,
  mintPlaceholderValues,
  placeholderValuesForRow,
  type MachineFixture,
} from './machineTokens';

const CONVERTER: MachineFixture = {
  jobType: 'CONVERTER_TASK',
  jobId: 'job-own',
  otherJobId: 'job-other',
  finishedJobId: 'job-finished',
  revokedJobId: 'job-revoked',
  invokedBy: 'user-invoker',
  workId: 'work-1',
  workVersionId: 'work-version-1',
  cdn: 'https://cdn.test/',
  cdnKey: '0190c3a4-0000-7000-8000-0000000000a1',
  otherWorkId: 'work-2',
  otherWorkVersionId: 'work-version-2',
  otherCdnKey: '0190c3a4-0000-7000-8000-0000000000a2',
  siteName: 'test-site',
};
const CHECK: MachineFixture = {
  jobType: 'CHECK',
  jobId: 'check-own',
  otherJobId: 'check-other',
  finishedJobId: 'check-finished',
  revokedJobId: 'check-revoked',
  invokedBy: 'user-invoker',
};
/**
 * A worker type whose profile reads a check run and the submission states a job names: job update, pdf-stored on its run, and status:write on its submission with its states.
 */
const RUN_PROFILE: TokenProfile = {
  jobType: 'TEST_RUN_JOB',
  client: 'test-worker',
  ttlSeconds: 3600,
  renewable: false,
  details: (job) => [
    { type: 'job', id: job.id, actions: ['update'] },
    ...(job.runId
      ? [{ type: 'check_run' as const, id: job.runId, actions: ['pdf-stored:write'] }]
      : []),
    ...(job.submissionId
      ? [
          {
            type: 'submission' as const,
            id: job.submissionId,
            actions: ['status:write'],
            states: job.states ?? [],
          },
        ]
      : []),
  ],
};
const RUN_JOB: MachineFixture = {
  jobType: 'TEST_RUN_JOB',
  jobId: 'run-job-own',
  otherJobId: 'run-job-other',
  finishedJobId: 'run-job-finished',
  revokedJobId: 'run-job-revoked',
  invokedBy: 'user-invoker',
  workId: 'work-3',
  workVersionId: 'work-version-3',
  runId: 'run-own',
  otherWorkId: 'work-4',
  otherWorkVersionId: 'work-version-4',
  otherRunId: 'run-other',
  siteName: 'test-site',
  submissionId: 'submission-1',
  states: ['TEST_DONE', 'TEST_FAILED'],
};
const PROFILES = new Map<string, TokenProfile>([
  ...Object.entries(CORE_TOKEN_PROFILES),
  ['TEST_RUN_JOB', RUN_PROFILE],
]);
const FIXTURES = new Map([
  ['CONVERTER_TASK', CONVERTER],
  ['CHECK', CHECK],
  ['TEST_RUN_JOB', RUN_JOB],
]);

async function signing() {
  return {
    handshakeIssuer: TEST_SECRETS.handshakeIssuer,
    handshakeSecret: TEST_SECRETS.handshakeSecret,
    keys: await machine.keys(),
    profiles: PROFILES,
    identityAudience: TEST_IDENTITY_ISSUER.audience,
  };
}

async function valueOf(text: string, fixtures = FIXTURES) {
  const values = await mintPlaceholderValues(
    parseMachinePlaceholders(text),
    fixtures,
    await signing(),
  );
  expect([...values.keys()]).toEqual([text]);
  return values.get(text)!;
}

const lookup = () =>
  memoryJobLookup([
    jobRow({ id: CONVERTER.jobId }),
    jobRow({ id: CONVERTER.otherJobId }),
    jobRow({ id: CONVERTER.finishedJobId, status: JobStatus.COMPLETED }),
    // The seeded revoked job's version was bumped after its token was minted (version 1)
    jobRow({ id: CONVERTER.revokedJobId, token_version: 2 }),
  ]);

describe('job token placeholders', () => {
  test('own: verifies for the own job, on behalf of the invoker, with the type profile', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.principal).toMatchObject({
      kind: 'job',
      jobId: CONVERTER.jobId,
      jobType: 'CONVERTER_TASK',
      onBehalfOf: CONVERTER.invokedBy,
      client: CORE_TOKEN_PROFILES.CONVERTER_TASK.client,
    });
    expect(result.claims.authorization_details).toContainEqual({
      type: 'work_version',
      id: CONVERTER.workVersionId,
      actions: ['files:write', 'contains:write'],
    });
  });

  test("own: an upload grant under the linked version's cdn_key", async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result.ok && result.claims.authorization_details).toContainEqual({
      type: 'upload',
      cdn: CONVERTER.cdn,
      key_prefix: `${CONVERTER.cdnKey}/`,
      actions: ['stage', 'commit'],
    });
  });

  test('other-job: a valid token for the other job', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:other-job}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result.ok && result.principal.jobId).toBe(CONVERTER.otherJobId);
  });

  test("other-job: its grants are the other job's own work version and key", async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:other-job}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toContainEqual({
      type: 'work_version',
      id: CONVERTER.otherWorkVersionId,
      actions: ['files:write', 'contains:write'],
    });
    expect(result.claims.authorization_details).toContainEqual({
      type: 'upload',
      cdn: CONVERTER.cdn,
      key_prefix: `${CONVERTER.otherCdnKey}/`,
      actions: ['stage', 'commit'],
    });
    expect(JSON.stringify(result.claims.authorization_details)).not.toContain(
      CONVERTER.workVersionId,
    );
  });

  test('finished-job: a token for the COMPLETED job, refused on its status', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:finished-job}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result).toEqual({ ok: false, failure: 'status' });
  });

  test('expired: refused on exp', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:expired}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result).toEqual({ ok: false, failure: 'exp' });
  });

  test('revoked: a version 1 token for the revoked job, whose row is at version 2', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:revoked}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result).toEqual({ ok: false, failure: 'ver' });
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    expect(payload.act.sub).toBe(`job:${CONVERTER.revokedJobId}`);
    expect(payload.ver).toBe(1);
  });

  test('other-key: signed with a key the server does not trust', async () => {
    const token = await valueOf('${JOB_TOKEN:CONVERTER_TASK:other-key}');
    const result = await verifyJobToken(token, await machine.keys(), { jobs: lookup() });
    expect(result).toEqual({ ok: false, failure: 'signature' });
  });

  test("own and other-job: a profile that reads a run gets the job's own run, and the fixture's states", async () => {
    const claims = (token: string) =>
      JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    const own = claims(await valueOf('${JOB_TOKEN:TEST_RUN_JOB}'));
    expect(own.authorization_details).toEqual([
      { type: 'job', id: RUN_JOB.jobId, actions: ['update'] },
      { type: 'check_run', id: RUN_JOB.runId, actions: ['pdf-stored:write'] },
      {
        type: 'submission',
        id: RUN_JOB.submissionId,
        actions: ['status:write'],
        states: ['TEST_DONE', 'TEST_FAILED'],
      },
    ]);
    const other = claims(await valueOf('${JOB_TOKEN:TEST_RUN_JOB:other-job}'));
    expect(other.authorization_details).toContainEqual({
      type: 'check_run',
      id: RUN_JOB.otherRunId,
      actions: ['pdf-stored:write'],
    });
  });

  test('a job type with no token profile throws', async () => {
    const fixtures = new Map([['IN_PROCESS', { ...CHECK, jobType: 'IN_PROCESS' }]]);
    await expect(
      mintPlaceholderValues(
        parseMachinePlaceholders('${JOB_TOKEN:IN_PROCESS}'),
        fixtures,
        await signing(),
      ),
    ).rejects.toThrow(/IN_PROCESS/);
  });
});

describe('legacy handshake placeholders', () => {
  const verify = (token: string, secret: string = TEST_SECRETS.handshakeSecret) =>
    verifyHandshakeToken(token, TEST_SECRETS.handshakeIssuer, secret) as {
      aud?: string;
      jobId?: string;
      exp?: number;
    };

  test('own: aud is the job type, jobId the own job', async () => {
    expect(verify(await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK}'))).toMatchObject({
      aud: 'CONVERTER_TASK',
      jobId: CONVERTER.jobId,
    });
  });

  test('other-job and finished-job name those jobs', async () => {
    expect(verify(await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK:other-job}')).jobId).toBe(
      CONVERTER.otherJobId,
    );
    expect(verify(await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK:finished-job}')).jobId).toBe(
      CONVERTER.finishedJobId,
    );
  });

  test('wrong-aud: the own job, with another job type as aud', async () => {
    const claims = verify(await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK:wrong-aud}'));
    expect(claims.jobId).toBe(CONVERTER.jobId);
    expect(claims.aud).not.toBe('CONVERTER_TASK');
    expect(verify(await valueOf('${LEGACY_HANDSHAKE:CHECK:wrong-aud}')).aud).not.toBe('CHECK');
  });

  test('expired and other-key do not verify', async () => {
    const expired = await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK:expired}');
    expect(() => verify(expired)).toThrow();
    const otherKey = await valueOf('${LEGACY_HANDSHAKE:CONVERTER_TASK:other-key}');
    expect(() => verify(otherKey)).toThrow();
  });
});

describe('cron and queue placeholders', () => {
  test('a cron token for the endpoint verifies with the cron verifier', async () => {
    const token = await valueOf('${CRON_TOKEN:POST:/v1/loopback}');
    const result = await verifyCronToken(token, await machine.keys());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toEqual([
      { type: 'endpoint', method: 'POST', path: '/v1/loopback', actions: ['invoke'] },
    ]);
  });

  test('a legacy cron token carries the endpoint scope', async () => {
    const token = await valueOf('${LEGACY_CRON_TOKEN:POST:/v1/loopback}');
    expect(
      verifyHandshakeToken(token, TEST_SECRETS.handshakeIssuer, TEST_SECRETS.handshakeSecret),
    ).toMatchObject({ endpoint_scope: 'POST:/v1/loopback' });
  });

  test('a queue stamp verifies against the own job message', async () => {
    const token = await valueOf('${QUEUE_STAMP:CONVERTER_TASK}');
    const result = await verifyQueueStamp(token, await machine.keys(), {
      job_id: CONVERTER.jobId,
      job_type: 'CONVERTER_TASK',
    });
    expect(result.ok).toBe(true);
  });
});

describe('id placeholders', () => {
  test('JOB_ID names the own, other, finished or revoked job', async () => {
    expect(await valueOf('${JOB_ID:CONVERTER_TASK}')).toBe(CONVERTER.jobId);
    expect(await valueOf('${JOB_ID:CONVERTER_TASK:other-job}')).toBe(CONVERTER.otherJobId);
    expect(await valueOf('${JOB_ID:CONVERTER_TASK:finished-job}')).toBe(CONVERTER.finishedJobId);
    expect(await valueOf('${JOB_ID:CONVERTER_TASK:revoked}')).toBe(CONVERTER.revokedJobId);
  });

  test('WORK_ID, WORK_VERSION_ID and SITE_NAME come from the fixture', async () => {
    expect(await valueOf('${WORK_ID:CONVERTER_TASK}')).toBe(CONVERTER.workId);
    expect(await valueOf('${WORK_VERSION_ID:CONVERTER_TASK}')).toBe(CONVERTER.workVersionId);
    expect(await valueOf('${SITE_NAME:CONVERTER_TASK}')).toBe(CONVERTER.siteName);
  });

  test("CDN, CDN_KEY and the other job's work ids come from the fixture", async () => {
    expect(await valueOf('${CDN:CONVERTER_TASK}')).toBe(CONVERTER.cdn);
    expect(await valueOf('${CDN_KEY:CONVERTER_TASK}')).toBe(CONVERTER.cdnKey);
    expect(await valueOf('${CDN:CONVERTER_TASK:other-job}')).toBe(CONVERTER.cdn);
    expect(await valueOf('${CDN_KEY:CONVERTER_TASK:other-job}')).toBe(CONVERTER.otherCdnKey);
    expect(await valueOf('${WORK_ID:CONVERTER_TASK:other-job}')).toBe(CONVERTER.otherWorkId);
    expect(await valueOf('${WORK_VERSION_ID:CONVERTER_TASK:other-job}')).toBe(
      CONVERTER.otherWorkVersionId,
    );
  });

  test("RUN_ID names the own job's check run, or the other job's", async () => {
    expect(await valueOf('${RUN_ID:TEST_RUN_JOB}')).toBe(RUN_JOB.runId);
    expect(await valueOf('${RUN_ID:TEST_RUN_JOB:other-job}')).toBe(RUN_JOB.otherRunId);
    await expect(valueOf('${RUN_ID:CONVERTER_TASK}')).rejects.toThrow(/RUN_ID:CONVERTER_TASK/);
  });

  test('an id the fixture did not seed throws', async () => {
    await expect(valueOf('${SUBMISSION_ID:CHECK}')).rejects.toThrow(/SUBMISSION_ID:CHECK/);
  });

  test('a job type with no fixture throws', async () => {
    await expect(valueOf('${JOB_ID:OTHER_TYPE}')).rejects.toThrow(/OTHER_TYPE/);
  });
});

describe('fixtureJobTypes', () => {
  test('every job type a placeholder names, and none for cron placeholders', () => {
    const placeholders = parseMachinePlaceholders(
      '${JOB_TOKEN:CHECK} ${LEGACY_HANDSHAKE:CONVERTER_TASK} ${QUEUE_STAMP:CHECK} ' +
        '${WORK_ID:OTHER} ${CRON_TOKEN:POST:/v1/loopback} ${LEGACY_CRON_TOKEN:POST:/v1/loopback}',
    );
    expect(fixtureJobTypes(placeholders)).toEqual(['CHECK', 'CONVERTER_TASK', 'OTHER']);
  });

  test('which fixtures need a work version or a submission linked', () => {
    const placeholders = parseMachinePlaceholders(
      '${WORK_VERSION_ID:A} ${SUBMISSION_ID:B} ${SITE_NAME:C} ${JOB_TOKEN:D}',
    );
    expect(fixtureJobTypes(placeholders, 'work')).toEqual(['A']);
    // A CDN or CDN_KEY placeholder needs the linked work version too
    expect(fixtureJobTypes(parseMachinePlaceholders('${CDN_KEY:E} ${CDN:F}'), 'work')).toEqual([
      'E',
      'F',
    ]);
    expect(fixtureJobTypes(placeholders, 'submission')).toEqual(['B']);
  });

  test('a RUN_ID needs a check run on the linked work version, so it needs the work version too', () => {
    const placeholders = parseMachinePlaceholders('${RUN_ID:G} ${WORK_ID:H} ${JOB_TOKEN:I}');
    expect(fixtureJobTypes(placeholders, 'run')).toEqual(['G']);
    expect(fixtureJobTypes(placeholders, 'work')).toEqual(['G', 'H']);
  });
});

/**
 * 1.2 fix: the sweep seeds its jobs and mints placeholder values once, before any test, and a late
 * suite runs many minutes after (CI: about 14). A value whose meaning depends on "now" (a job
 * token expired a minute ago, inside the 5-minute renewal grace; a cron token, which lives 15
 * minutes) is minted again when the row runs; ids and queue stamps (no expiry) keep their seeded
 * value.
 */
describe('placeholders minted when the row runs', () => {
  const SWEEP_MINUTES = 15;
  const nowSeconds = () => Math.floor(Date.now() / 1000);
  const TEXTS = [
    '${JOB_TOKEN:CONVERTER_TASK:expired}',
    '${JOB_TOKEN:CONVERTER_TASK}',
    '${CRON_TOKEN:POST:/v1/loopback}',
    '${LEGACY_HANDSHAKE:CONVERTER_TASK}',
    '${QUEUE_STAMP:CONVERTER_TASK}',
    '${JOB_ID:CONVERTER_TASK}',
  ];
  const placeholders = TEXTS.flatMap((text) => parseMachinePlaceholders(text));

  async function seededLongAgo() {
    return mintPlaceholderValues(placeholders, FIXTURES, {
      ...(await signing()),
      now: nowSeconds() - SWEEP_MINUTES * 60,
    });
  }

  test('tokens with an expiry are minted when used; ids and queue stamps are not', () => {
    const byText = new Map(placeholders.map((p) => [p.text, isMintedWhenUsed(p)]));
    expect(Object.fromEntries(byText)).toEqual({
      '${JOB_TOKEN:CONVERTER_TASK:expired}': true,
      '${JOB_TOKEN:CONVERTER_TASK}': true,
      '${CRON_TOKEN:POST:/v1/loopback}': true,
      '${LEGACY_HANDSHAKE:CONVERTER_TASK}': true,
      '${QUEUE_STAMP:CONVERTER_TASK}': false,
      '${JOB_ID:CONVERTER_TASK}': false,
    });
  });

  test('a row resolved 15 minutes after seeding still gets an in-grace expired job token', async () => {
    const seeded = await seededLongAgo();
    const text = '${JOB_TOKEN:CONVERTER_TASK:expired}';
    // As seeded, it is past the renewal grace by the time a late suite runs: the CI failure
    expect(
      await verifyJobToken(seeded.get(text)!, await machine.keys(), {
        jobs: lookup(),
        graceSeconds: 300,
      }),
    ).toEqual({ ok: false, failure: 'exp' });

    const row = await placeholderValuesForRow(
      [`Bearer ${text}`],
      placeholders,
      seeded,
      FIXTURES,
      await signing(),
    );
    const token = row.get(text)!;
    // Expired (refused with no grace), and inside the grace now
    expect(await verifyJobToken(token, await machine.keys(), { jobs: lookup() })).toEqual({
      ok: false,
      failure: 'exp',
    });
    expect(
      (await verifyJobToken(token, await machine.keys(), { jobs: lookup(), graceSeconds: 300 })).ok,
    ).toBe(true);
  });

  test('a cron token seeded 15 minutes ago would have expired; the row gets a live one', async () => {
    const seeded = await seededLongAgo();
    const text = '${CRON_TOKEN:POST:/v1/loopback}';
    expect(await verifyCronToken(seeded.get(text)!, await machine.keys())).toEqual({
      ok: false,
      failure: 'exp',
    });
    const row = await placeholderValuesForRow(
      [`Bearer ${text}`],
      placeholders,
      seeded,
      FIXTURES,
      await signing(),
    );
    expect((await verifyCronToken(row.get(text)!, await machine.keys())).ok).toBe(true);
  });

  test('ids and queue stamps keep their seeded values; placeholders the row does not name are not minted again', async () => {
    const seeded = await seededLongAgo();
    const row = await placeholderValuesForRow(
      ['/v1/jobs/${JOB_ID:CONVERTER_TASK}', '{"stamp":"${QUEUE_STAMP:CONVERTER_TASK}"}'],
      placeholders,
      seeded,
      FIXTURES,
      await signing(),
    );
    for (const text of TEXTS) expect(row.get(text), text).toBe(seeded.get(text));
  });
});

/**
 * `${IDENTITY_TOKEN:<variant>}` is a Google-shaped identity token from the test issuer
 * (the key the SCMS test config trusts as `api.platformIdentity.testJwks`), for the signing's
 * audience. It names no job: the URL does. Checked here with the real verifier.
 */
describe('identity token placeholders', () => {
  const cfg = platformIdentityConfig(
    testConfig({ api: { platformIdentity: identityConfig() } as any }),
  )!;
  const keys = identityKeySourceFor(cfg);
  const verify = async (variant: string) =>
    verifyPlatformIdentityToken(await valueOf(`\${IDENTITY_TOKEN:${variant}}`), cfg, { keys });

  test('own: the listed converter worker, for the audience', async () => {
    const result = await verify('own');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.identity.email).toBe(TEST_IDENTITY_ISSUER.workerEmail);
  });

  test.each([
    ['wrong-aud', 'aud'],
    ['other-email', 'not_allowed'],
    ['other-key', 'signature'],
    ['expired', 'exp'],
    ['unverified', 'email'],
  ])('%s: refused with %s', async (variant, failure) => {
    expect(await verify(variant)).toEqual({ ok: false, failure });
  });

  test('needs no job fixture, and is minted when the row runs', () => {
    const [p] = parseMachinePlaceholders('${IDENTITY_TOKEN:own}');
    expect(fixtureJobTypes([p])).toEqual([]);
    expect(isMintedWhenUsed(p)).toBe(true);
  });

  test('a signing with no identity audience throws', async () => {
    const { identityAudience: _unused, ...withoutAudience } = await signing();
    await expect(
      mintPlaceholderValues(
        parseMachinePlaceholders('${IDENTITY_TOKEN:own}'),
        FIXTURES,
        withoutAudience,
      ),
    ).rejects.toThrow(/audience/);
  });
});

/**
 * Each seeded fixture job carries `token_details` as a dispatch for exchange writes
 * them: its type's profile details for that job, at token version 1. The revoked job's row is at
 * version 2, so its stored details are stale and its exchange is refused.
 */
describe('fixtureTokenDetails', () => {
  test('every seeded job gets its profile details at version 1, the own and other jobs with their own work', () => {
    const details = fixtureTokenDetails(CONVERTER, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    expect([...details.keys()].sort()).toEqual(
      [
        CONVERTER.jobId,
        CONVERTER.otherJobId,
        CONVERTER.finishedJobId,
        CONVERTER.revokedJobId,
      ].sort(),
    );
    expect(details.get(CONVERTER.jobId)).toEqual({
      ver: 1,
      authorization_details: [
        { type: 'job', id: CONVERTER.jobId, actions: ['update'] },
        {
          type: 'work_version',
          id: CONVERTER.workVersionId,
          actions: ['files:write', 'contains:write'],
        },
        {
          type: 'upload',
          cdn: CONVERTER.cdn,
          key_prefix: `${CONVERTER.cdnKey}/`,
          actions: ['stage', 'commit'],
        },
      ],
      nonce_sha256: createHash('sha256').update(testExchangeNonce(CONVERTER.jobId)).digest('hex'),
    });
    expect(details.get(CONVERTER.otherJobId)?.authorization_details).toContainEqual({
      type: 'work_version',
      id: CONVERTER.otherWorkVersionId,
      actions: ['files:write', 'contains:write'],
    });
    expect(details.get(CONVERTER.revokedJobId)?.ver).toBe(1);
  });

  test("a profile that reads a run and states gets each job's own run and the fixture's states", () => {
    const details = fixtureTokenDetails(RUN_JOB, RUN_PROFILE);
    expect(details.get(RUN_JOB.jobId)?.authorization_details).toContainEqual({
      type: 'check_run',
      id: RUN_JOB.runId,
      actions: ['pdf-stored:write'],
    });
    expect(details.get(RUN_JOB.otherJobId)?.authorization_details).toContainEqual({
      type: 'check_run',
      id: RUN_JOB.otherRunId,
      actions: ['pdf-stored:write'],
    });
    expect(details.get(RUN_JOB.jobId)?.authorization_details).toContainEqual(
      expect.objectContaining({ type: 'submission', states: ['TEST_DONE', 'TEST_FAILED'] }),
    );
  });

  test('a type with no profile gets none', () => {
    expect(fixtureTokenDetails(CHECK, undefined).size).toBe(0);
  });

  test("each seeded job's stored nonce hash is its EXCHANGE_NONCE's, and the nonces differ", async () => {
    const details = fixtureTokenDetails(CONVERTER, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    const nonces = new Set<string>();
    for (const [variant, id] of [
      ['', CONVERTER.jobId],
      [':other-job', CONVERTER.otherJobId],
      [':finished-job', CONVERTER.finishedJobId],
      [':revoked', CONVERTER.revokedJobId],
    ] as const) {
      const nonce = await valueOf(`\${EXCHANGE_NONCE:CONVERTER_TASK${variant}}`);
      expect(nonce).toBe(testExchangeNonce(id));
      expect(details.get(id)?.nonce_sha256).toBe(createHash('sha256').update(nonce).digest('hex'));
      nonces.add(nonce);
    }
    expect(nonces.size).toBe(4);
  });
});
