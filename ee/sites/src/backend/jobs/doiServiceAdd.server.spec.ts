// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  addDoiRecord: vi.fn(),
  doiServiceFromConfig: vi.fn(),
  insertJobRow: vi.fn(),
  dbUpdateJob: vi.fn(async (id: string, data: any) => ({ id, ...data })),
  prisma: {} as any,
}));
vi.mock('../doiService/client.server.js', async (orig) => ({
  ...(await orig<any>()),
  addDoiRecord: mocks.addDoiRecord,
}));
vi.mock('../doiService/config.server.js', () => ({
  doiServiceFromConfig: mocks.doiServiceFromConfig,
}));
vi.mock('./schedule.server.js', () => ({ insertJobRow: mocks.insertJobRow }));
vi.mock('@curvenote/scms-server', () => ({
  SlackEventType: {
    DOI_SERVICE_NOT_ADDED: 'DOI_SERVICE_NOT_ADDED',
    DOI_SERVICE_ADDED: 'DOI_SERVICE_ADDED',
  },
  createArticleUrl: (site: { domains: { default: boolean; hostname: string }[] }, id: string) => {
    const domain = site.domains.find((d) => d.default) ?? site.domains[0];
    return domain ? `https://${domain.hostname}/articles/${id}` : undefined;
  },
  getPrismaClient: async () => mocks.prisma,
  dbUpdateJob: mocks.dbUpdateJob,
}));

import { scheduledAtAfter } from './backoff.js';
import { doiServiceAddHandler } from './doiServiceAdd.server.js';

const ARTICLE = 'https://journal.example.com/articles/work-1';
const deposit = (overrides: { status?: string; domains?: object[] } = {}) => ({
  registration: { doi: '10.62329/abcd1234', status: overrides.status ?? 'REGISTERED' },
  submission_version: {
    work_version: { work_id: 'work-1' },
    submission: {
      site: {
        domains: overrides.domains ?? [{ default: true, hostname: 'journal.example.com' }],
      },
    },
  },
});
const job = (attempt = 1) =>
  ({
    id: 'job-a',
    job_type: 'DOI_SERVICE_ADD',
    payload: { depositId: 'dep-1', siteId: 'site-a', attempt },
  }) as any;
const ctx = { $config: {}, sendSlackNotification: vi.fn() } as any;
const retry = (reason: string) => ({ state: 'retry', reason });
const rejected = (reason: string) => ({ state: 'rejected', reason });
const dbError = Object.assign(new Error('Invalid query: secret-token'), {
  name: 'PrismaClientKnownRequestError',
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma = { doiDeposit: { findUnique: vi.fn().mockResolvedValue(deposit()) } };
  mocks.insertJobRow.mockResolvedValue({ jobId: 'job-next' });
  mocks.doiServiceFromConfig.mockReturnValue({
    url: 'https://doi.example.com',
    token: 'secret-token',
    origin: 'scms',
  });
});

const lastJobUpdate = () => mocks.dbUpdateJob.mock.calls.at(-1)?.[1];
const slackEvents = () => ctx.sendSlackNotification.mock.calls.map(([m]: any) => m.eventType);

describe('doiServiceAddHandler', () => {
  it('adds the DOI pointing at /articles/<work id> on the primary domain', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'added' });
    await doiServiceAddHandler(ctx, job());
    expect(mocks.addDoiRecord).toHaveBeenCalledWith(expect.anything(), {
      doi: '10.62329/abcd1234',
      url: ARTICLE,
    });
    expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
  });

  it('completes when the DOI already points at the same article (a repeated job)', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'exists', url: ARTICLE });
    await doiServiceAddHandler(ctx, job());
    expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
  });

  it('fails without overwriting when the DOI already points elsewhere, naming both targets', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'exists', url: 'https://other.example.com/x' });
    await doiServiceAddHandler(ctx, job());
    expect(lastJobUpdate()).toMatchObject({ status: 'FAILED' });
    expect(lastJobUpdate().message).toContain('https://other.example.com/x');
    expect(lastJobUpdate().message).toContain(ARTICLE);
  });

  it.each(['DOI service request failed: TimeoutError', 'DOI service answered 503'])(
    'reschedules while the service is unavailable (%s), counting the attempt',
    async (reason) => {
      mocks.addDoiRecord.mockResolvedValue(retry(reason));
      await doiServiceAddHandler(ctx, job(3));
      expect(mocks.insertJobRow).toHaveBeenCalledWith(mocks.prisma, {
        jobType: 'DOI_SERVICE_ADD',
        payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 4 },
        scheduledAt: expect.any(String),
      });
      expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
    },
  );

  it('keeps rescheduling long after any Crossref horizon, at most an hour apart', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('down'));
    const before = Date.now();
    await doiServiceAddHandler(ctx, job(500));
    const { scheduledAt } = mocks.insertJobRow.mock.calls[0][1];
    expect(new Date(scheduledAt).getTime() - before).toBeLessThanOrEqual(60 * 60_000 + 1000);
  });

  it('reschedules while the DOI service config is missing, without calling the service', async () => {
    mocks.doiServiceFromConfig.mockImplementation(() => {
      throw new Error('DOI service config is missing or invalid: app.extensions.sites.doiService');
    });
    await doiServiceAddHandler(ctx, job(2));
    expect(mocks.addDoiRecord).not.toHaveBeenCalled();
    expect(mocks.insertJobRow).toHaveBeenCalledWith(mocks.prisma, {
      jobType: 'DOI_SERVICE_ADD',
      payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 3 },
      scheduledAt: expect.any(String),
    });
    expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
  });

  it('logs each retry as an error, with the reason the attempt failed', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.doiServiceFromConfig.mockImplementation(() => {
      throw new Error('DOI service config is missing or invalid: app.extensions.sites.doiService');
    });
    await doiServiceAddHandler(ctx, job(2));
    expect(error).toHaveBeenCalledWith(
      '[doi-job]',
      'job-a',
      expect.stringContaining('DOI service config is missing or invalid'),
    );
  });

  it('runs the attempt that alerts, 6, about 50 minutes after Crossref confirms the DOI', () => {
    const now = new Date('2026-10-07T10:00:00.000Z');
    const firstRun = scheduledAtAfter(now, 1);
    const sixthRun = [1, 2, 3, 4, 5].reduce(
      (runAt, attempt) => scheduledAtAfter(new Date(runAt), attempt),
      firstRun,
    );
    expect((new Date(sixthRun).getTime() - now.getTime()) / 60_000).toBe(49);
  });

  it('fails without retrying when the service rejects the DOI', async () => {
    mocks.addDoiRecord.mockResolvedValue(rejected('DOI service answered 400'));
    await doiServiceAddHandler(ctx, job());
    expect(mocks.insertJobRow).not.toHaveBeenCalled();
    expect(lastJobUpdate()).toMatchObject({ status: 'FAILED' });
  });

  it('fails without calling the service when the site has no domain', async () => {
    mocks.prisma.doiDeposit.findUnique.mockResolvedValue(deposit({ domains: [] }));
    await doiServiceAddHandler(ctx, job());
    expect(mocks.addDoiRecord).not.toHaveBeenCalled();
    expect(lastJobUpdate()).toMatchObject({ status: 'FAILED' });
  });

  it('does nothing when the registration is not REGISTERED', async () => {
    mocks.prisma.doiDeposit.findUnique.mockResolvedValue(deposit({ status: 'FAILED' }));
    await doiServiceAddHandler(ctx, job());
    expect(mocks.addDoiRecord).not.toHaveBeenCalled();
    expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
  });

  it('fails when the deposit is gone', async () => {
    mocks.prisma.doiDeposit.findUnique.mockResolvedValue(null);
    await doiServiceAddHandler(ctx, job());
    expect(lastJobUpdate()).toMatchObject({ status: 'FAILED' });
  });

  it.each([
    ['reading the deposit', () => mocks.prisma.doiDeposit.findUnique.mockRejectedValue(dbError)],
    ['calling the client', () => mocks.addDoiRecord.mockRejectedValue(dbError)],
  ])('reschedules after an error %s, recording only its name', async (_, arrange) => {
    arrange();
    await doiServiceAddHandler(ctx, job(2));
    expect(mocks.insertJobRow).toHaveBeenCalledWith(mocks.prisma, {
      jobType: 'DOI_SERVICE_ADD',
      payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 3 },
      scheduledAt: expect.any(String),
    });
    expect(lastJobUpdate()).toMatchObject({ status: 'COMPLETED' });
    expect(lastJobUpdate().message).toContain('PrismaClientKnownRequestError');
    expect(lastJobUpdate().message).not.toContain('secret-token');
  });

  it('never throws, so the runner cannot run the attempt again and start a second chain', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    mocks.dbUpdateJob.mockRejectedValueOnce(dbError);
    await expect(doiServiceAddHandler(ctx, job(2))).resolves.toBeUndefined();
    expect(mocks.insertJobRow).toHaveBeenCalledTimes(1);
  });
});

describe('Slack alerts to Curvenote', () => {
  it('stays silent on a transient failure before attempt 6', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    for (const attempt of [1, 2, 3, 4, 5]) {
      await doiServiceAddHandler(ctx, job(attempt));
    }
    expect(ctx.sendSlackNotification).not.toHaveBeenCalled();
  });

  it('alerts once when attempt 6 still fails, and not again after', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    await doiServiceAddHandler(ctx, job(6));
    await doiServiceAddHandler(ctx, job(7));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    const [message] = ctx.sendSlackNotification.mock.calls[0];
    expect(message).toMatchObject({
      color: 'danger',
      metadata: expect.objectContaining({ doi: '10.62329/abcd1234', url: ARTICLE }),
    });
    expect(message.message).toContain('DOI service answered 503');
  });

  it.each([
    ['a 400', () => mocks.addDoiRecord.mockResolvedValue(rejected('DOI service answered 400'))],
    [
      'another target',
      () =>
        mocks.addDoiRecord.mockResolvedValue({
          state: 'exists',
          url: 'https://other.example.com/x',
        }),
    ],
    [
      'no domain',
      () => mocks.prisma.doiDeposit.findUnique.mockResolvedValue(deposit({ domains: [] })),
    ],
  ])('alerts right away on %s, which retrying cannot fix', async (_, arrange) => {
    arrange();
    await doiServiceAddHandler(ctx, job(1));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    expect(lastJobUpdate()).toMatchObject({ status: 'FAILED' });
  });

  it('says the DOI is on the service when a retry adds it after the alert', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'added' });
    await doiServiceAddHandler(ctx, job(7));
    expect(slackEvents()).toEqual(['DOI_SERVICE_ADDED']);
    const [message] = ctx.sendSlackNotification.mock.calls[0];
    expect(message.color).toBe('good');
    expect(message.message).toBe(
      `10.62329/abcd1234 is on the DOI service now, pointing at ${ARTICLE}`,
    );
  });

  it('says the DOI is on the service even when recording the job fails', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'added' });
    mocks.dbUpdateJob.mockRejectedValueOnce(dbError);
    await doiServiceAddHandler(ctx, job(7));
    expect(slackEvents()).toEqual(['DOI_SERVICE_ADDED']);
  });

  it('says nothing when a retry succeeds before any alert', async () => {
    mocks.addDoiRecord.mockResolvedValue({ state: 'added' });
    await doiServiceAddHandler(ctx, job(3));
    expect(ctx.sendSlackNotification).not.toHaveBeenCalled();
  });

  it('reschedules and completes the job before alerting, so a slow Slack cannot end the chain', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    await doiServiceAddHandler(ctx, job(6));
    const alertedAt = ctx.sendSlackNotification.mock.invocationCallOrder[0];
    expect(mocks.insertJobRow.mock.invocationCallOrder[0]).toBeLessThan(alertedAt);
    expect(mocks.dbUpdateJob.mock.invocationCallOrder.at(-1)).toBeLessThan(alertedAt);
  });

  it('fails the job before alerting on a failure retrying cannot fix', async () => {
    mocks.addDoiRecord.mockResolvedValue(rejected('DOI service answered 400'));
    await doiServiceAddHandler(ctx, job(1));
    const alertedAt = ctx.sendSlackNotification.mock.invocationCallOrder[0];
    expect(mocks.dbUpdateJob.mock.invocationCallOrder.at(-1)).toBeLessThan(alertedAt);
  });

  it('alerts with the error name when it cannot schedule the next attempt', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    const dbDown = Object.assign(new Error("Can't reach database server secret-token"), {
      name: 'PrismaClientInitializationError',
    });
    mocks.insertJobRow.mockRejectedValue(dbDown);
    await doiServiceAddHandler(ctx, job(2));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    const [message] = ctx.sendSlackNotification.mock.calls[0];
    expect(message.message).toBe(
      '10.62329/abcd1234 could not be added to the DOI service: PrismaClientInitializationError scheduling attempt 3; no further attempt is scheduled, add it to the DOI service by hand',
    );
    expect(JSON.stringify(message)).not.toContain('secret-token');
  });

  it('sends no alert when recording the job fails after the next attempt is scheduled', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    mocks.dbUpdateJob.mockRejectedValueOnce(dbError);
    await doiServiceAddHandler(ctx, job(2));
    expect(ctx.sendSlackNotification).not.toHaveBeenCalled();
  });

  it('still alerts at attempt 6 when recording the job fails after the next attempt is scheduled', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    mocks.dbUpdateJob.mockRejectedValueOnce(dbError);
    await doiServiceAddHandler(ctx, job(6));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
  });

  it('still alerts on a failure retrying cannot fix when recording the job fails', async () => {
    mocks.addDoiRecord.mockResolvedValue(rejected('DOI service answered 400'));
    mocks.dbUpdateJob.mockRejectedValueOnce(dbError);
    await doiServiceAddHandler(ctx, job(1));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
  });

  it('stays silent after an error before attempt 6, and alerts once at attempt 6', async () => {
    mocks.prisma.doiDeposit.findUnique.mockRejectedValue(dbError);
    await doiServiceAddHandler(ctx, job(5));
    expect(ctx.sendSlackNotification).not.toHaveBeenCalled();
    await doiServiceAddHandler(ctx, job(6));
    await doiServiceAddHandler(ctx, job(7));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    const [message] = ctx.sendSlackNotification.mock.calls[0];
    expect(message.message).toBe(
      'The DOI of deposit dep-1 could not be added to the DOI service in 6 attempts: PrismaClientKnownRequestError; still retrying',
    );
  });

  it('alerts that no attempt is scheduled when it cannot reschedule after an error', async () => {
    mocks.prisma.doiDeposit.findUnique.mockRejectedValue(dbError);
    mocks.insertJobRow.mockRejectedValue(new Error('still down'));
    await doiServiceAddHandler(ctx, job(2));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    expect(ctx.sendSlackNotification.mock.calls[0][0].message).toBe(
      'The DOI of deposit dep-1 could not be added to the DOI service: Error scheduling attempt 3; no further attempt is scheduled, add it to the DOI service by hand',
    );
  });

  it.each([
    [
      'another target',
      () =>
        mocks.addDoiRecord.mockResolvedValue({
          state: 'exists',
          url: 'https://other.example.com/x',
        }),
      `10.62329/abcd1234 points at https://other.example.com/x at the DOI service, not ${ARTICLE}; it was not changed and will not be retried`,
    ],
    [
      'a 400',
      () => mocks.addDoiRecord.mockResolvedValue(rejected('DOI service answered 400')),
      '10.62329/abcd1234 was not added to the DOI service and will not be retried: DOI service answered 400',
    ],
    [
      'no domain',
      () => mocks.prisma.doiDeposit.findUnique.mockResolvedValue(deposit({ domains: [] })),
      '10.62329/abcd1234 was not added to the DOI service and will not be retried: the Site has no domain to point it at',
    ],
  ])('says exactly what happened on %s', async (_, arrange, expected) => {
    arrange();
    await doiServiceAddHandler(ctx, job(1));
    expect(ctx.sendSlackNotification.mock.calls[0][0].message).toBe(expected);
  });

  it('says how many attempts failed when attempt 6 still cannot add the DOI', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 503'));
    await doiServiceAddHandler(ctx, job(6));
    expect(ctx.sendSlackNotification.mock.calls[0][0].message).toBe(
      '10.62329/abcd1234 could not be added to the DOI service in 6 attempts: DOI service answered 503; still retrying',
    );
  });

  it('leaves the URL out of the alert when the Site has no domain', async () => {
    mocks.prisma.doiDeposit.findUnique.mockResolvedValue(deposit({ domains: [] }));
    await doiServiceAddHandler(ctx, job(1));
    const [message] = ctx.sendSlackNotification.mock.calls[0];
    expect(message.metadata).not.toHaveProperty('url');
  });

  it('never puts the token in a Slack message', async () => {
    mocks.addDoiRecord.mockResolvedValue(retry('DOI service answered 401'));
    await doiServiceAddHandler(ctx, job(6));
    expect(slackEvents()).toEqual(['DOI_SERVICE_NOT_ADDED']);
    expect(JSON.stringify(ctx.sendSlackNotification.mock.calls)).not.toContain('secret-token');
  });
});
