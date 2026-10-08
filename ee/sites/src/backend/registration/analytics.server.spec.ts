// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ captureServerEvent: vi.fn() }));
vi.mock('@curvenote/scms-server', () => server);

import {
  DOI_EVENT,
  trackDoiAttempted,
  trackDoiOutcome,
  trackDoiRefused,
} from './analytics.server.js';

const config = { analytics: { posthog: { projectToken: 'phc_test' } } } as any;

function prisma(overrides: { registration?: any; attempt?: number; mode?: string | null } = {}) {
  return {
    doiDeposit: {
      findUnique: vi.fn().mockResolvedValue({
        date_created: '2026-10-05T10:00:00.000Z',
        registration: {
          id: 'reg-1',
          site_id: 'site-a',
          content_type: 'PREPRINT',
          created_by_id: 'user-1',
          ...overrides.registration,
        },
      }),
      count: vi.fn().mockResolvedValue(overrides.attempt ?? 1),
    },
    siteDoiConfig: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          overrides.mode === null ? null : { mode: overrides.mode ?? 'CURVENOTE_PREFIX' },
        ),
    },
    submission: {
      findFirst: vi.fn().mockResolvedValue({ kind: { doi_content_type: 'JOURNAL_ARTICLE' } }),
    },
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('trackDoiAttempted', () => {
  it('sends the attempt with type, account method, ids and the attempt number, in the background', async () => {
    await trackDoiAttempted(prisma({ attempt: 2 }), config, {
      depositId: 'dep-2',
      userId: 'user-9',
    });
    expect(server.captureServerEvent).toHaveBeenCalledWith(
      config,
      {
        distinctId: 'user-9',
        event: 'doi_registration_attempted',
        properties: {
          registration_type: 'preprint',
          account_method: 'curvenote_managed',
          site_id: 'site-a',
          registration_id: 'reg-1',
          deposit_id: 'dep-2',
          attempt_number: 2,
        },
      },
      { background: true },
    );
  });

  it('counts the attempts made up to and including this one', async () => {
    const p = prisma();
    await trackDoiAttempted(p, config, { depositId: 'dep-1', userId: 'u' });
    expect(p.doiDeposit.count).toHaveBeenCalledWith({
      where: { registration_id: 'reg-1', date_created: { lte: '2026-10-05T10:00:00.000Z' } },
    });
  });

  it('never throws when the database fails', async () => {
    const p = prisma();
    p.doiDeposit.findUnique.mockRejectedValue(new Error('db down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      trackDoiAttempted(p, config, { depositId: 'dep-1', userId: 'u' }),
    ).resolves.toBeUndefined();
    expect(server.captureServerEvent).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('trackDoiOutcome', () => {
  it('sends success to whoever started the registration, flagged when it had a warning', async () => {
    await trackDoiOutcome(
      prisma({ registration: { content_type: 'JOURNAL_ARTICLE' }, mode: 'CUSTOM_PREFIX' }),
      config,
      {
        depositId: 'dep-1',
        outcome: 'succeeded',
        hasWarning: true,
      },
    );
    expect(server.captureServerEvent).toHaveBeenCalledWith(config, {
      distinctId: 'user-1',
      event: 'doi_registration_succeeded',
      properties: {
        registration_type: 'journal_article',
        account_method: 'organization_managed',
        site_id: 'site-a',
        registration_id: 'reg-1',
        deposit_id: 'dep-1',
        attempt_number: 1,
        has_warning: true,
      },
    });
  });

  it('sends a failure with only the coarse code', async () => {
    await trackDoiOutcome(prisma(), config, {
      depositId: 'dep-1',
      outcome: 'failed',
      failureCode: 'crossref_rejected',
    });
    const [, event] = server.captureServerEvent.mock.calls[0];
    expect(event.event).toBe('doi_registration_failed');
    expect(event.properties.failure_code).toBe('crossref_rejected');
    expect(Object.keys(event.properties).sort()).toEqual(
      [
        'account_method',
        'attempt_number',
        'deposit_id',
        'failure_code',
        'registration_id',
        'registration_type',
        'site_id',
      ].sort(),
    );
  });

  it('waits for the send (a job must deliver it before it returns)', async () => {
    await trackDoiOutcome(prisma(), config, {
      depositId: 'dep-1',
      outcome: 'failed',
      failureCode: 'x',
    });
    expect(server.captureServerEvent.mock.calls[0]).toHaveLength(2);
  });

  it('sends nothing when the registrant no longer exists', async () => {
    await trackDoiOutcome(prisma({ registration: { created_by_id: null } }), config, {
      depositId: 'dep-1',
      outcome: 'failed',
      failureCode: 'x',
    });
    expect(server.captureServerEvent).not.toHaveBeenCalled();
  });

  it('leaves out a type or account method it does not know', async () => {
    await trackDoiOutcome(
      prisma({ registration: { content_type: 'DATASET' }, mode: null }),
      config,
      {
        depositId: 'dep-1',
        outcome: 'failed',
        failureCode: 'x',
      },
    );
    const props = server.captureServerEvent.mock.calls[0][1].properties;
    expect(props.registration_type).toBeUndefined();
    expect(props.account_method).toBeUndefined();
  });

  it('never throws when the send fails', async () => {
    server.captureServerEvent.mockRejectedValue(new Error('boom'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      trackDoiOutcome(prisma(), config, {
        depositId: 'dep-1',
        outcome: 'failed',
        failureCode: 'x',
      }),
    ).resolves.toBeUndefined();
    error.mockRestore();
  });
});

describe('trackDoiRefused', () => {
  const refusal = {
    ok: false,
    status: 409,
    code: 'not_published',
    error: 'Publish this submission to register a DOI.',
  } as any;

  it('sends the coarse reason, never the message', async () => {
    await trackDoiRefused(prisma(), config, {
      userId: 'user-1',
      siteId: 'site-a',
      submissionId: 'sub-1',
      refusal,
    });
    expect(server.captureServerEvent).toHaveBeenCalledWith(
      config,
      {
        distinctId: 'user-1',
        event: 'doi_registration_refused',
        properties: {
          registration_type: 'journal_article',
          account_method: 'curvenote_managed',
          site_id: 'site-a',
          refusal_reason: 'not_published',
        },
      },
      { background: true },
    );
    expect(JSON.stringify(server.captureServerEvent.mock.calls)).not.toContain('Publish this');
  });

  it('counts only the blocking issues, never their text', async () => {
    await trackDoiRefused(prisma(), config, {
      userId: 'user-1',
      siteId: 'site-a',
      submissionId: 'sub-1',
      refusal: {
        ...refusal,
        code: 'deposit_not_ready',
        issues: [
          { severity: 'blocking', code: 'no_title', message: 'Title "Secret thesis" is missing.' },
          { severity: 'warning', code: 'no_orcid', message: 'No ORCID.' },
          { severity: 'blocking', code: 'no_abstract', message: 'Abstract is missing.' },
        ],
      },
    });
    const props = server.captureServerEvent.mock.calls[0][1].properties;
    expect(props.blocking_issue_count).toBe(2);
    expect(JSON.stringify(props)).not.toContain('Secret thesis');
  });

  it('never throws', async () => {
    const p = prisma();
    p.submission.findFirst.mockRejectedValue(new Error('db down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      trackDoiRefused(p, config, { userId: 'u', siteId: 's', submissionId: 'x', refusal }),
    ).resolves.toBeUndefined();
    error.mockRestore();
  });
});

describe('DOI_EVENT', () => {
  it('names the four events', () => {
    expect(Object.values(DOI_EVENT).sort()).toEqual([
      'doi_registration_attempted',
      'doi_registration_failed',
      'doi_registration_refused',
      'doi_registration_succeeded',
    ]);
  });
});
