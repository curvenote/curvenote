// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const activity = vi.hoisted(() => ({ writeRegistrationActivity: vi.fn() }));
vi.mock('./activity.server.js', () => activity);
const analytics = vi.hoisted(() => ({ trackDoiOutcome: vi.fn() }));
vi.mock('./analytics.server.js', () => analytics);
const schedule = vi.hoisted(() => ({ insertJobRow: vi.fn() }));
vi.mock('../jobs/schedule.server.js', () => schedule);

import { CROSSREF_REJECTED } from './failure.js';
import { applyDepositResult, failDeposit, isOpenDeposit } from './result.server.js';

function prisma() {
  const p: any = {
    doiDeposit: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    doiRegistration: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    submission: { update: vi.fn().mockResolvedValue({ id: 'sub-1' }) },
  };
  p.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(p));
  return p;
}

const deposit = {
  id: 'dep-1',
  status: 'QUEUED',
  submission_version_id: 'sv-1',
  registration: {
    id: 'reg-1',
    doi: '10.62329/abcd1234',
    status: 'SUBMITTING',
    submission_id: 'sub-1',
    site_id: 'site-a',
  },
};

type Outcome = 'success' | 'warning' | 'failure';

function completed(outcome: Outcome, records: { status: Outcome; message: string }[]) {
  return {
    state: 'completed' as const,
    submissionId: '1735620245',
    batchId: 'dep-1',
    outcome,
    records: records.map((record) => ({ ...record, doi: '10.62329/abcd1234' })),
  };
}

const resultXmlPath = 'crossref/results/dep-1.xml';
const notify = {
  jobType: 'DOI_NOTIFY',
  payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 1 },
  scheduledAt: expect.any(String),
};

let p: any;
beforeEach(() => {
  vi.clearAllMocks();
  p = prisma();
});

describe('isOpenDeposit', () => {
  it.each([
    ['PENDING', true],
    ['QUEUED', true],
    ['SUCCEEDED', false],
    ['FAILED', false],
  ])('treats a %s attempt as open: %s', (status, open) => {
    expect(isOpenDeposit(status)).toBe(open);
  });
});

describe('failDeposit', () => {
  it('fails an open attempt (sending or waiting) and the registration with the given error', async () => {
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(p.doiDeposit.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'dep-1', status: { in: ['PENDING', 'QUEUED'] } },
        data: expect.objectContaining({ status: 'FAILED', error: 'internal_error' }),
      }),
    );
    expect(p.doiRegistration.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'reg-1', status: 'SUBMITTING' },
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
    expect(activity.writeRegistrationActivity).toHaveBeenCalledWith(
      p,
      expect.objectContaining({
        type: 'DOI_REGISTRATION_FAILED',
        userId: 'sa-1',
        data: { doi: '10.62329/abcd1234', depositId: 'dep-1', error: 'internal_error' },
      }),
    );
  });

  it('does not write DOI_REGISTRATION_FAILED when the registration is no longer SUBMITTING', async () => {
    p.doiRegistration.updateMany.mockResolvedValue({ count: 0 });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(activity.writeRegistrationActivity).not.toHaveBeenCalled();
  });

  it('schedules the email in the transaction that fails the registration', async () => {
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(schedule.insertJobRow).toHaveBeenCalledExactlyOnceWith(p, notify);
  });

  it('schedules no email when the registration had already left SUBMITTING', async () => {
    p.doiRegistration.updateMany.mockResolvedValue({ count: 0 });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(schedule.insertJobRow).not.toHaveBeenCalled();
  });

  it('is a no-op when the attempt already has a result (redelivery)', async () => {
    p.doiDeposit.updateMany.mockResolvedValue({ count: 0 });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(p.doiRegistration.updateMany).not.toHaveBeenCalled();
    expect(activity.writeRegistrationActivity).not.toHaveBeenCalled();
  });
});

describe('applyDepositResult', () => {
  it('schedules adding the DOI to the DOI service in the transaction that registers it', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'ok' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(schedule.insertJobRow).toHaveBeenCalledWith(p, {
      jobType: 'DOI_SERVICE_ADD',
      payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 1 },
      scheduledAt: expect.any(String),
    });
  });

  it('schedules nothing when the registration was already resolved (redelivered poll)', async () => {
    p.doiRegistration.updateMany.mockResolvedValue({ count: 0 });
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'ok' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(schedule.insertJobRow).not.toHaveBeenCalled();
  });

  it('schedules only the email when Crossref rejected the deposit', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('failure', [{ status: 'failure', message: 'bad' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(schedule.insertJobRow).toHaveBeenCalledExactlyOnceWith(p, notify);
  });

  it('schedules the email in the transaction that registers the DOI', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'ok' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(schedule.insertJobRow).toHaveBeenCalledWith(p, notify);
  });

  it('registers on success: attempt SUCCEEDED, registration REGISTERED, Submission.doi set, activity written', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'Successfully added' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.doiDeposit.updateMany).toHaveBeenCalledWith({
      where: { id: 'dep-1', status: { in: ['PENDING', 'QUEUED'] } },
      data: expect.objectContaining({
        status: 'SUCCEEDED',
        result_xml_path: resultXmlPath,
        crossref_submission_id: '1735620245',
        completed_at: expect.any(String),
      }),
    });
    expect(p.doiDeposit.updateMany.mock.calls[0][0].data.warning).toBeUndefined();
    expect(p.doiRegistration.updateMany).toHaveBeenCalledWith({
      where: { id: 'reg-1', status: 'SUBMITTING' },
      data: expect.objectContaining({ status: 'REGISTERED', registered_at: expect.any(String) }),
    });
    expect(p.submission.update).toHaveBeenCalledWith({
      where: { id: 'sub-1' },
      data: { doi: '10.62329/abcd1234' },
      select: { id: true },
    });
    expect(activity.writeRegistrationActivity).toHaveBeenCalledWith(p, {
      type: 'DOI_REGISTRATION_COMPLETED',
      siteId: 'site-a',
      submissionId: 'sub-1',
      submissionVersionId: 'sv-1',
      userId: 'sa-1',
      data: { doi: '10.62329/abcd1234', depositId: 'dep-1', warning: undefined },
    });
  });

  it('registers with a warning: the warning records message is kept on the attempt and the activity', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('warning', [{ status: 'warning', message: 'Added with conflict' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.doiDeposit.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'SUCCEEDED',
      warning: 'Added with conflict',
    });
    expect(p.submission.update).toHaveBeenCalled();
    expect(activity.writeRegistrationActivity).toHaveBeenCalledWith(
      p,
      expect.objectContaining({
        type: 'DOI_REGISTRATION_COMPLETED',
        userId: 'sa-1',
        data: expect.objectContaining({ warning: 'Added with conflict' }),
      }),
    );
  });

  it('fails on a rejection with Crossref message, and never touches Submission.doi', async () => {
    const xsd = 'Error validating schema crossref5.3.1.xsd : Error: cvc-complex-type.2.4.a';
    await applyDepositResult(p, {
      deposit,
      result: completed('failure', [{ status: 'failure', message: xsd }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.doiDeposit.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'FAILED',
      error: xsd,
      result_xml_path: resultXmlPath,
      crossref_submission_id: '1735620245',
    });
    expect(p.doiRegistration.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
    expect(p.submission.update).not.toHaveBeenCalled();
    expect(activity.writeRegistrationActivity).toHaveBeenCalledWith(
      p,
      expect.objectContaining({
        type: 'DOI_REGISTRATION_FAILED',
        userId: 'sa-1',
        data: expect.objectContaining({ error: xsd }),
      }),
    );
  });

  it('stores the crossref_rejected code when Crossref rejected without a message', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('failure', [{ status: 'failure', message: '' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.doiDeposit.updateMany.mock.calls[0][0].data.error).toBe(CROSSREF_REJECTED);
  });

  it('second apply is a no-op: nothing is written when the attempt already has a result', async () => {
    p.doiDeposit.updateMany.mockResolvedValue({ count: 0 });
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'Successfully added' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.doiRegistration.updateMany).not.toHaveBeenCalled();
    expect(p.submission.update).not.toHaveBeenCalled();
    expect(activity.writeRegistrationActivity).not.toHaveBeenCalled();
  });

  it('leaves Submission.doi and the timeline alone when the registration is no longer SUBMITTING', async () => {
    p.doiRegistration.updateMany.mockResolvedValue({ count: 0 });
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'Successfully added' }]),
      resultXmlPath,
      userId: 'sa-1',
    });
    expect(p.submission.update).not.toHaveBeenCalled();
    expect(activity.writeRegistrationActivity).not.toHaveBeenCalled();
  });
});

describe('analytics', () => {
  const config = { analytics: { posthog: { projectToken: 'phc_test' } } } as any;

  it('reports a failed registration once, with the coarse code', async () => {
    await failDeposit(p, { deposit, error: 'no_result_after_horizon', userId: 'sa-1', config });
    expect(analytics.trackDoiOutcome).toHaveBeenCalledTimes(1);
    expect(analytics.trackDoiOutcome).toHaveBeenCalledWith(p, config, {
      depositId: 'dep-1',
      outcome: 'failed',
      failureCode: 'no_result_after_horizon',
    });
  });

  it('reports nothing when no config is passed', async () => {
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1' });
    expect(analytics.trackDoiOutcome).not.toHaveBeenCalled();
  });

  it('reports nothing on a redelivered message (the attempt already has a result)', async () => {
    p.doiDeposit.updateMany.mockResolvedValue({ count: 0 });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1', config });
    expect(analytics.trackDoiOutcome).not.toHaveBeenCalled();
  });

  it('reports nothing when the registration had already left SUBMITTING', async () => {
    p.doiRegistration.updateMany.mockResolvedValue({ count: 0 });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1', config });
    expect(analytics.trackDoiOutcome).not.toHaveBeenCalled();
  });

  it('reports the event only after the transaction has committed', async () => {
    let committed = false;
    p.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => {
      const result = await fn(p);
      committed = true;
      return result;
    });
    analytics.trackDoiOutcome.mockImplementation(async () => {
      expect(committed).toBe(true);
    });
    await failDeposit(p, { deposit, error: 'internal_error', userId: 'sa-1', config });
    expect(analytics.trackDoiOutcome).toHaveBeenCalledTimes(1);
  });

  it('reports success, without a warning', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('success', [{ status: 'success', message: 'Successfully added' }]),
      resultXmlPath,
      userId: 'sa-1',
      config,
    });
    expect(analytics.trackDoiOutcome).toHaveBeenCalledTimes(1);
    expect(analytics.trackDoiOutcome).toHaveBeenCalledWith(p, config, {
      depositId: 'dep-1',
      outcome: 'succeeded',
      hasWarning: false,
    });
  });

  it('reports success with a warning as success, flagged', async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('warning', [{ status: 'warning', message: 'Added with conflict' }]),
      resultXmlPath,
      userId: 'sa-1',
      config,
    });
    expect(analytics.trackDoiOutcome).toHaveBeenCalledWith(p, config, {
      depositId: 'dep-1',
      outcome: 'succeeded',
      hasWarning: true,
    });
  });

  it("reports a Crossref rejection as the coarse code, never Crossref's message", async () => {
    await applyDepositResult(p, {
      deposit,
      result: completed('failure', [
        { status: 'failure', message: 'Title "Secret thesis" is bad' },
      ]),
      resultXmlPath,
      userId: 'sa-1',
      config,
    });
    expect(analytics.trackDoiOutcome).toHaveBeenCalledTimes(1);
    expect(analytics.trackDoiOutcome).toHaveBeenCalledWith(p, config, {
      depositId: 'dep-1',
      outcome: 'failed',
      failureCode: CROSSREF_REJECTED,
    });
    expect(JSON.stringify(analytics.trackDoiOutcome.mock.calls)).not.toContain('Secret thesis');
  });

  it('reports a result once even when it is delivered twice', async () => {
    const input = {
      deposit,
      result: completed('success', [{ status: 'success', message: 'ok' }]),
      resultXmlPath,
      userId: 'sa-1',
      config,
    };
    await applyDepositResult(p, input);
    p.doiDeposit.updateMany.mockResolvedValue({ count: 0 });
    await applyDepositResult(p, input);
    expect(analytics.trackDoiOutcome).toHaveBeenCalledTimes(1);
  });
});
