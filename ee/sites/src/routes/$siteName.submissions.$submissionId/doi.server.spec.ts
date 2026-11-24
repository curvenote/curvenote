// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { userHasScope, userHasSiteScope } from '@curvenote/scms-server';
import { scopes } from '@curvenote/scms-core';
import { crossrefCredentialsFromConfig } from '../../backend/crossref/client.server.js';
import { doiServiceFromConfig } from '../../backend/doiService/config.server.js';
import { startRegistration } from '../../backend/registration/start.server.js';
import { enableKindForRegistration } from '../../backend/registration/enableKind.server.js';
import { dbSaveAuthorTypes } from '../../backend/doi/authorTypes.db.server.js';
import { actionRegisterDoi } from './doi.server.js';

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(async () => ({ fake: 'prisma' })),
  userHasScope: vi.fn(),
  userHasSiteScope: vi.fn(),
}));
vi.mock('../../backend/crossref/client.server.js', () => ({
  crossrefCredentialsFromConfig: vi.fn(),
}));
vi.mock('../../backend/doiService/config.server.js', () => ({
  doiServiceFromConfig: vi.fn(),
}));
vi.mock('../../backend/registration/start.server.js', () => ({
  startRegistration: vi.fn(),
}));
vi.mock('../../backend/registration/enableKind.server.js', () => ({
  enableKindForRegistration: vi.fn(),
}));
vi.mock('../../backend/doi/authorTypes.db.server.js', () => ({
  dbSaveAuthorTypes: vi.fn(),
}));

function withAuthorTypes(value: string): FormData {
  const form = new FormData();
  form.set('author_types', value);
  return form;
}

const ctx = {
  site: { id: 'site-a', name: 'science' },
  user: { id: 'user-1' },
  $config: {},
} as unknown as SiteContextWithUser;

type Rejection = { data: { error: string }; init?: { status: number } };
type Success = { data: { info: string }; init?: { status: number } };

describe('actionRegisterDoi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userHasSiteScope).mockReturnValue(true);
    vi.mocked(userHasScope).mockImplementation(
      (_user, scope) => scope === scopes.app.sites.doi.feature,
    );
    vi.mocked(crossrefCredentialsFromConfig).mockReturnValue({ prefix: '10.62329' } as never);
    vi.mocked(doiServiceFromConfig).mockReset();
  });

  it('refuses without site.doi.register', async () => {
    vi.mocked(userHasSiteScope).mockReturnValue(false);
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(vi.mocked(userHasSiteScope)).toHaveBeenCalledWith(
      ctx.user,
      'site:doi:register',
      'site-a',
    );
    expect(result.init?.status).toBe(403);
    expect(result.data).toEqual({
      error: 'You do not have permission to register DOIs on this site.',
    });
    expect(vi.mocked(crossrefCredentialsFromConfig)).not.toHaveBeenCalled();
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it('refuses without the DOI feature flag', async () => {
    vi.mocked(userHasScope).mockReturnValue(false);
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(vi.mocked(userHasScope).mock.calls[0][1]).toBe('app:sites:doi:feature');
    expect(result.init?.status).toBe(403);
    expect(result.data).toEqual({
      error: 'DOI registration is not available for this account.',
    });
    expect(vi.mocked(crossrefCredentialsFromConfig)).not.toHaveBeenCalled();
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it('reports an unconfigured deployment', async () => {
    vi.mocked(crossrefCredentialsFromConfig).mockImplementation(() => {
      throw new Error('Crossref config is missing or invalid: api.crossref.password');
    });
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(result.init?.status).toBe(500);
    expect(result.data).toEqual({
      error: 'DOI registration is not configured on this deployment.',
    });
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it('reports an unconfigured deployment when the DOI service config is missing', async () => {
    vi.mocked(doiServiceFromConfig).mockImplementation(() => {
      throw new Error(
        'DOI service config is missing or invalid: app.extensions.sites.doiService.url',
      );
    });
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(result.init?.status).toBe(500);
    expect(result.data).toEqual({
      error: 'DOI registration is not configured on this deployment.',
    });
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it("starts the registration for the URL's submission on the current site", async () => {
    vi.mocked(startRegistration).mockResolvedValue({ ok: true, doi: '10.1/x' });
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Success;
    expect(vi.mocked(startRegistration).mock.calls[0]).toEqual([
      ctx,
      { prisma: { fake: 'prisma' }, creds: { prefix: '10.62329' } },
      { siteId: 'site-a', submissionId: 'sub-1', userId: 'user-1' },
    ]);
    expect(vi.mocked(enableKindForRegistration)).not.toHaveBeenCalled();
    expect(result.data).toEqual({ info: 'DOI registration started for 10.1/x.' });
  });

  it('saves the author answers for the site, then starts the registration', async () => {
    vi.mocked(startRegistration).mockResolvedValue({ ok: true, doi: '10.1/x' });
    const answers = [
      { name: 'n.orth', type: 'ORGANIZATION' },
      { name: 'Count All Pebbles', type: 'ORGANIZATION' },
    ];
    await actionRegisterDoi(ctx, 'sub-1', withAuthorTypes(JSON.stringify(answers)));
    expect(vi.mocked(dbSaveAuthorTypes)).toHaveBeenCalledWith(
      { fake: 'prisma' },
      'site-a',
      answers,
    );
    expect(vi.mocked(dbSaveAuthorTypes).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(startRegistration).mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['not json'],
    ['{}'],
    ['[{"name":"n.orth","type":"COLLECTIVE"}]'],
    ['[{"name":" ","type":"PERSON"}]'],
  ])('refuses author answers it cannot read (%s)', async (value) => {
    const result = (await actionRegisterDoi(ctx, 'sub-1', withAuthorTypes(value))) as Rejection;
    expect(result.init?.status).toBe(400);
    expect(result.data).toEqual({ error: 'Choose a person or an organization for each author.' });
    expect(vi.mocked(dbSaveAuthorTypes)).not.toHaveBeenCalled();
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it('joins only the blocking issues into the error', async () => {
    vi.mocked(startRegistration).mockResolvedValue({
      ok: false,
      status: 400,
      error: 'The deposit is not ready.',
      issues: [
        { severity: 'blocking', code: 'missing_title', message: 'Title is missing.' },
        { severity: 'warning', code: 'missing_abstract', message: 'No abstract found' },
        { severity: 'blocking', code: 'missing_date', message: 'No date.' },
      ],
    });
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(result.init?.status).toBe(400);
    expect(result.data).toEqual({
      error: 'The deposit is not ready. Title is missing. No date.',
    });
  });

  it('passes 409 through', async () => {
    vi.mocked(startRegistration).mockResolvedValue({
      ok: false,
      status: 409,
      error: 'A registration is already in progress.',
    });
    const result = (await actionRegisterDoi(ctx, 'sub-1', new FormData())) as Rejection;
    expect(result.init?.status).toBe(409);
    expect(result.data).toEqual({ error: 'A registration is already in progress.' });
  });

  describe('with a content type', () => {
    const withType = (value: string) => {
      const form = new FormData();
      form.set('content_type', value);
      return form;
    };

    it('refuses without site.doi.configure', async () => {
      vi.mocked(userHasSiteScope).mockImplementation(
        (_user, scope) => scope === scopes.site.doi.register,
      );
      const result = (await actionRegisterDoi(ctx, 'sub-1', withType('PREPRINT'))) as Rejection;
      expect(vi.mocked(userHasSiteScope)).toHaveBeenCalledWith(
        ctx.user,
        scopes.site.doi.configure,
        'site-a',
      );
      expect(result.init?.status).toBe(403);
      expect(result.data).toEqual({
        error: 'You do not have permission to turn on DOIs for this kind.',
      });
      expect(vi.mocked(enableKindForRegistration)).not.toHaveBeenCalled();
      expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
    });

    it('refuses a value that is not a DOI content type', async () => {
      const result = (await actionRegisterDoi(ctx, 'sub-1', withType('BOOK'))) as Rejection;
      expect(result.init?.status).toBe(400);
      expect(vi.mocked(enableKindForRegistration)).not.toHaveBeenCalled();
      expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
    });

    it('returns the failure when the kind cannot be turned on', async () => {
      vi.mocked(enableKindForRegistration).mockResolvedValue({
        ok: false,
        status: 400,
        error: 'Set up the journal before mapping a Kind to Journal Article. Nothing was saved.',
      });
      const result = (await actionRegisterDoi(ctx, 'sub-1', withType('PREPRINT'))) as Rejection;
      expect(result.init?.status).toBe(400);
      expect(result.data).toEqual({
        error: 'Set up the journal before mapping a Kind to Journal Article. Nothing was saved.',
      });
      expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
    });

    it('starts the registration once the kind is on', async () => {
      vi.mocked(enableKindForRegistration).mockResolvedValue({ ok: true });
      vi.mocked(startRegistration).mockResolvedValue({ ok: true, doi: '10.1/x' });
      const result = (await actionRegisterDoi(ctx, 'sub-1', withType('PREPRINT'))) as Success;
      expect(vi.mocked(enableKindForRegistration)).toHaveBeenCalledWith(
        { prisma: { fake: 'prisma' }, creds: { prefix: '10.62329' } },
        {
          siteId: 'site-a',
          submissionId: 'sub-1',
          actor: { userId: 'user-1', canManageDoiRoles: false },
          contentType: 'PREPRINT',
        },
      );
      expect(vi.mocked(startRegistration)).toHaveBeenCalledWith(ctx, expect.anything(), {
        siteId: 'site-a',
        submissionId: 'sub-1',
        userId: 'user-1',
        contentType: 'PREPRINT',
      });
      expect(result.data).toEqual({ info: 'DOI registration started for 10.1/x.' });
    });
  });

  describe('with the content type the admin reviewed', () => {
    const reviewed = (value: string) => {
      const form = new FormData();
      form.set('expected_content_type', value);
      return form;
    };

    it('refuses a value that is not a DOI content type', async () => {
      const result = (await actionRegisterDoi(ctx, 'sub-1', reviewed('BOOK'))) as Rejection;
      expect(result.init?.status).toBe(400);
      expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
    });

    it('registers as that type for a viewer who can only register', async () => {
      vi.mocked(userHasSiteScope).mockImplementation(
        (_user, scope) => scope === scopes.site.doi.register,
      );
      vi.mocked(startRegistration).mockResolvedValue({ ok: true, doi: '10.1/x' });
      const result = (await actionRegisterDoi(ctx, 'sub-1', reviewed('PREPRINT'))) as Success;
      expect(vi.mocked(enableKindForRegistration)).not.toHaveBeenCalled();
      expect(vi.mocked(startRegistration)).toHaveBeenCalledWith(ctx, expect.anything(), {
        siteId: 'site-a',
        submissionId: 'sub-1',
        userId: 'user-1',
        contentType: 'PREPRINT',
      });
      expect(result.data).toEqual({ info: 'DOI registration started for 10.1/x.' });
    });
  });
});
