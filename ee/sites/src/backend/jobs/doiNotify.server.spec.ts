// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  dbUpdateJob: vi.fn(),
}));
const TEMPLATES = vi.hoisted(() => [{ eventType: 'DOI_REGISTRATION_FAILED' }]);
vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: async () => ({
    doiDeposit: { findUnique: mocks.findUnique, updateMany: mocks.updateMany },
  }),
  dbUpdateJob: mocks.dbUpdateJob,
}));
vi.mock('../emails/templates.js', () => ({ doiEmailTemplates: () => TEMPLATES }));

import { doiNotifyHandler } from './doiNotify.server.js';

const ctx = {
  $config: { app: { adminUrl: 'https://scms.test' } },
  asBaseUrl: (path: string) => `http://localhost${path}`,
  sendEmail: vi.fn(),
} as any;
const job = {
  id: 'job-n1',
  job_type: 'DOI_NOTIFY',
  payload: { depositId: 'dep-1', siteId: 'site-a', attempt: 1 },
};
const row = {
  id: 'dep-1',
  status: 'FAILED',
  error: 'Author name missing',
  warning: null,
  date_created: '2026-10-21T14:02:11.000Z',
  created_by: { email: 'editor@north.test' },
  submission_version: { work_version: { title: 'Draft note 12' } },
  registration: {
    doi: '10.62329/abcd1234',
    registered_at: null,
    submission_id: 'sub-1',
    site: { name: 'north', title: 'n.orth' },
  },
};

function expectJobStatus(status: string) {
  expect(mocks.dbUpdateJob).toHaveBeenCalledWith('job-n1', expect.objectContaining({ status }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.findUnique.mockResolvedValue(row);
  mocks.updateMany.mockResolvedValue({ count: 1 });
  ctx.sendEmail.mockResolvedValue(undefined);
});

describe('doiNotifyHandler', () => {
  it('emails the starter the failure, with a link to the submission, ignoring unsubscribes', async () => {
    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'DOI_REGISTRATION_FAILED',
        to: 'editor@north.test',
        subject: 'DOI not registered: Draft note 12',
        ignoreUnsubscribe: true,
        templateProps: expect.objectContaining({
          button: {
            label: 'Fix and retry',
            href: 'https://scms.test/app/sites/north/submissions/sub-1',
          },
        }),
      }),
      TEMPLATES,
    );
    expectJobStatus('COMPLETED');
  });

  it('builds the link from the configured app origin, without doubling its trailing slash', async () => {
    const withSlash = { ...ctx, $config: { app: { adminUrl: 'https://scms.test/' } } };

    await doiNotifyHandler(withSlash, job);

    expect(ctx.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        templateProps: expect.objectContaining({
          button: {
            label: 'Fix and retry',
            href: 'https://scms.test/app/sites/north/submissions/sub-1',
          },
        }),
      }),
      TEMPLATES,
    );
  });

  it("links the site's DOI settings when DOIs were turned off for the site", async () => {
    mocks.findUnique.mockResolvedValue({ ...row, error: 'site_not_active' });

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        templateProps: expect.objectContaining({
          button: { label: 'Open DOI settings', href: 'https://scms.test/app/sites/north/doi' },
        }),
      }),
      TEMPLATES,
    );
  });

  it('passes when the attempt started and when the DOI was registered', async () => {
    mocks.findUnique.mockResolvedValue({
      ...row,
      status: 'SUCCEEDED',
      error: null,
      registration: { ...row.registration, registered_at: '2026-10-21T14:05:40.000Z' },
    });

    await doiNotifyHandler(ctx, job);

    const sent = ctx.sendEmail.mock.calls[0][0];
    expect(sent.templateProps.details.at(-1)).toEqual({
      label: 'Registered',
      value: 'October 21, 2026',
    });
  });

  it('claims the attempt before sending', async () => {
    await doiNotifyHandler(ctx, job);

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'dep-1', notified_at: null },
      data: { notified_at: expect.any(String) },
    });
    expect(mocks.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.sendEmail.mock.invocationCallOrder[0],
    );
  });

  it('sends nothing when the attempt was already notified (the job ran twice)', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).not.toHaveBeenCalled();
    expectJobStatus('COMPLETED');
  });

  it.each([
    ['the starter was deleted', { created_by: null }],
    ['the starter has no email', { created_by: { email: null } }],
  ])('sends nothing and claims nothing when %s', async (_case, override) => {
    mocks.findUnique.mockResolvedValue({ ...row, ...override });

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expectJobStatus('COMPLETED');
  });

  it('sends nothing for an attempt that could not be queued', async () => {
    mocks.findUnique.mockResolvedValue({ ...row, error: 'dispatch_failed' });

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expectJobStatus('COMPLETED');
  });

  it('emails the starter the registered DOI', async () => {
    mocks.findUnique.mockResolvedValue({ ...row, status: 'SUCCEEDED', error: null });

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'DOI_REGISTRATION_COMPLETED',
        to: 'editor@north.test',
        ignoreUnsubscribe: false,
      }),
      TEMPLATES,
    );
  });

  it('ends FAILED, not COMPLETED, when sending throws', async () => {
    ctx.sendEmail.mockRejectedValue(new Error('No template found'));

    await doiNotifyHandler(ctx, job);

    expectJobStatus('FAILED');
    expect(mocks.dbUpdateJob).not.toHaveBeenCalledWith(
      'job-n1',
      expect.objectContaining({ status: 'COMPLETED' }),
    );
  });

  it('releases the claim when sending throws, so the email can be sent again', async () => {
    ctx.sendEmail.mockRejectedValue(new Error('No template found'));

    await doiNotifyHandler(ctx, job);

    const claimedAt = mocks.updateMany.mock.calls[0][0].data.notified_at;
    expect(mocks.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'dep-1', notified_at: claimedAt },
      data: { notified_at: null },
    });
  });

  it("keeps the starter's address out of the job message and the log when sending throws", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    ctx.sendEmail.mockRejectedValue(new TypeError('lookup failed for editor@north.test'));

    await doiNotifyHandler(ctx, job);

    const written = JSON.stringify([mocks.dbUpdateJob.mock.calls, error.mock.calls]);
    expect(written).not.toContain('editor@north.test');
    expect(written).toContain('TypeError');
  });

  it('fails the job when the attempt does not exist', async () => {
    mocks.findUnique.mockResolvedValue(null);

    await doiNotifyHandler(ctx, job);

    expect(ctx.sendEmail).not.toHaveBeenCalled();
    expectJobStatus('FAILED');
  });
});
