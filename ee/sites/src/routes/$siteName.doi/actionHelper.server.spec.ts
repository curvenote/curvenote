// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { getPrismaClient, userHasScope } from '@curvenote/scms-server';
import { scopes } from '@curvenote/scms-core';
import { crossrefCredentialsFromConfig } from '../../backend/crossref/client.server.js';
import { getSiteWithAppData } from '../../backend/db.server.js';
import { configureCustom } from '../../backend/doi/configure.server.js';
import { generateJournalDoi } from '../../backend/doi/journal.generate.server.js';
import { searchSiteJournals } from '../../backend/doi/journal.search.server.js';
import { removeJournal, updateJournal } from '../../backend/doi/journal.server.js';
import { updateKindMapping } from '../../backend/doi/kinds.server.js';
import { bindRole } from '../../backend/doi/role.server.js';
import { runDoiIntent } from './actionHelper.server.js';

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(async () => ({ fake: 'prisma' })),
  userHasScope: vi.fn(),
  validateFormData: vi.fn((schema: any, formData: FormData) => schema.parse(formData)),
}));
vi.mock('../../backend/crossref/client.server.js', () => ({
  crossrefCredentialsFromConfig: vi.fn(),
}));
vi.mock('../../backend/db.server.js', () => ({ getSiteWithAppData: vi.fn() }));
vi.mock('../../backend/doi/configure.server.js', () => ({
  configureCurvenote: vi.fn(),
  configureCustom: vi.fn(),
  updatePrefix: vi.fn(),
}));
vi.mock('../../backend/doi/kinds.server.js', () => ({ updateKindMapping: vi.fn() }));
vi.mock('../../backend/doi/journal.server.js', () => ({
  updateJournal: vi.fn(),
  removeJournal: vi.fn(),
}));
vi.mock('../../backend/doi/journal.search.server.js', () => ({ searchSiteJournals: vi.fn() }));
vi.mock('../../backend/doi/journal.generate.server.js', () => ({ generateJournalDoi: vi.fn() }));
vi.mock('../../backend/doi/role.server.js', () => ({
  bindRole: vi.fn(),
  unlinkRole: vi.fn(),
  resetConfig: vi.fn(),
}));

const ctx = {
  site: { id: 'site-a', name: 'science' },
  user: { id: 'user-1' },
  $config: {},
} as unknown as SiteContextWithUser;
type Rejection = { data: { error: string }; init: { status: number } };

function form(fields: Record<string, string>) {
  const formData = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    formData.append(key, value);
  });
  return formData;
}

describe('runDoiIntent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(crossrefCredentialsFromConfig).mockReturnValue({ prefix: '10.62329' } as never);
    vi.mocked(getSiteWithAppData).mockResolvedValue({
      data: { doiCustomPrefixEnabled: true },
    } as never);
    // The preview feature flag is granted by default; system:doi:roles:manage (canManageDoiRoles)
    // stays false, as every test below already assumes.
    vi.mocked(userHasScope).mockImplementation(
      (_user, scope) => scope === scopes.app.sites.doi.feature,
    );
  });

  it('answers 403 when the user lacks the app:sites:doi:feature scope, before doing anything else', async () => {
    vi.mocked(userHasScope).mockReturnValue(false);
    const result = (await runDoiIntent(ctx, form({ intent: 'configure-curvenote' }))) as Rejection;
    expect(result.init.status).toBe(403);
    expect(vi.mocked(getPrismaClient)).not.toHaveBeenCalled();
    expect(vi.mocked(crossrefCredentialsFromConfig)).not.toHaveBeenCalled();
  });

  it('answers 400 to an unknown intent', async () => {
    const result = (await runDoiIntent(ctx, form({ intent: 'make-me-admin' }))) as Rejection;
    expect(result.init.status).toBe(400);
  });

  it('answers 500 when Crossref is not configured, without naming the fields', async () => {
    vi.mocked(crossrefCredentialsFromConfig).mockImplementation(() => {
      throw new Error('Crossref config is missing or invalid: api.crossref.password');
    });
    const result = (await runDoiIntent(ctx, form({ intent: 'configure-curvenote' }))) as Rejection;
    expect(result.init.status).toBe(500);
    expect(result.data.error).not.toContain('password');
  });

  it('passes the feature flag from site.data and the prefix to configureCustom', async () => {
    vi.mocked(configureCustom).mockResolvedValue({ ok: true, config: null });
    const result = await runDoiIntent(ctx, form({ intent: 'configure-custom', prefix: '10.5555' }));
    expect(result).toEqual({});
    expect(vi.mocked(configureCustom).mock.calls[0][1]).toEqual({
      siteId: 'site-a',
      actor: { userId: 'user-1', canManageDoiRoles: false },
      customPrefixEnabled: true,
      prefix: '10.5555',
    });
  });

  it('a holder of system:doi:roles:manage acts with canManageDoiRoles; system:admin is not asked', async () => {
    vi.mocked(userHasScope).mockImplementation(
      (_user, scope) =>
        scope === scopes.app.sites.doi.feature || scope === scopes.system.doi.roles.manage,
    );
    vi.mocked(bindRole).mockResolvedValue({ ok: true, info: 'bound' } as never);
    await runDoiIntent(ctx, form({ intent: 'bind-role', role: 'elms', occ: '0' }));
    expect(vi.mocked(bindRole).mock.calls[0][1]).toMatchObject({
      actor: { userId: 'user-1', canManageDoiRoles: true },
    });
    expect(vi.mocked(userHasScope).mock.calls.map((call) => call[1])).not.toContain(
      scopes.system.admin,
    );
  });

  it('derives canManageDoiRoles from the system:doi:roles:manage scope, never from the form', async () => {
    vi.mocked(bindRole).mockResolvedValue({
      ok: false,
      status: 403,
      error: 'Only a Curvenote system admin can do this.',
    });
    const result = (await runDoiIntent(
      ctx,
      form({ intent: 'bind-role', role: 'elms', occ: '0', canManageDoiRoles: 'true' }),
    )) as Rejection;
    expect(vi.mocked(bindRole).mock.calls[0][1]).toMatchObject({
      actor: { userId: 'user-1', canManageDoiRoles: false },
      role: 'elms',
      occ: 0,
    });
    expect(result.init.status).toBe(403);
  });

  it('maps a service failure to its status and error', async () => {
    vi.mocked(configureCustom).mockResolvedValue({
      ok: false,
      status: 400,
      error: 'Prefix not found at Crossref.',
    });
    const result = (await runDoiIntent(
      ctx,
      form({ intent: 'configure-custom', prefix: '10.5555' }),
    )) as Rejection;
    expect(result.init.status).toBe(400);
    expect(result.data).toEqual({ error: 'Prefix not found at Crossref.' });
  });

  it('answers 400 when occ is missing on an intent that needs it', async () => {
    const result = (await runDoiIntent(ctx, form({ intent: 'reset' }))) as Rejection;
    expect(result.init.status).toBe(400);
  });

  it('saves the kind mapping with the kinds from the form', async () => {
    vi.mocked(updateKindMapping).mockResolvedValue({ ok: true, config: null });
    const kinds = [
      { kindId: 'kind-1', doiContentType: 'PREPRINT' },
      { kindId: 'kind-2', doiContentType: null },
    ];

    const result = await runDoiIntent(
      ctx,
      form({ intent: 'update-kind-mapping', kinds: JSON.stringify(kinds) }),
    );

    expect(result).toEqual({ info: 'Eligible Submission Kinds saved.' });
    expect(vi.mocked(updateKindMapping).mock.calls[0][1]).toEqual({
      siteId: 'site-a',
      actor: { userId: 'user-1', canManageDoiRoles: false },
      kinds,
    });
  });

  it('answers 400 to a DOI content type Curvenote does not have', async () => {
    const kinds = [{ kindId: 'kind-1', doiContentType: 'DATASET' }];
    const result = (await runDoiIntent(
      ctx,
      form({ intent: 'update-kind-mapping', kinds: JSON.stringify(kinds) }),
    )) as Rejection;

    expect(result.init.status).toBe(400);
    expect(vi.mocked(updateKindMapping)).not.toHaveBeenCalled();
  });

  it('passes the journal form and the Site switch to updateJournal', async () => {
    vi.mocked(updateJournal).mockResolvedValue({ ok: true, config: null, info: 'Journal saved.' });
    const result = await runDoiIntent(
      ctx,
      form({
        intent: 'update-journal',
        title: 'Elemental Microscopy',
        abbrevTitle: 'EM',
        doi: '10.69761/EM',
      }),
    );
    expect(result).toEqual({ info: 'Journal saved.' });
    expect(vi.mocked(updateJournal).mock.calls[0][1]).toMatchObject({
      siteId: ctx.site.id,
      title: 'Elemental Microscopy',
      abbrevTitle: 'EM',
      doi: '10.69761/EM',
      issnElectronic: '',
      issnPrint: '',
    });
  });

  it('returns the field of a validation error', async () => {
    vi.mocked(updateJournal).mockResolvedValue({
      ok: false,
      status: 400,
      error: 'Enter the journal title.',
      field: 'title',
    });
    const result = (await runDoiIntent(ctx, form({ intent: 'update-journal' }))) as Rejection & {
      data: { field?: string };
    };
    expect(result.init.status).toBe(400);
    expect(result.data).toEqual({ error: 'Enter the journal title.', field: 'title' });
  });

  it('answers a search with the journals Crossref matches', async () => {
    const matches = [
      {
        title: 'OpenNotes: Journal of Small Open Research Notes',
        doi: '10.62329/ntcn7423',
        issnElectronic: null,
        issnPrint: null,
        takenByOtherSite: false,
      },
    ];
    vi.mocked(searchSiteJournals).mockResolvedValue({ ok: true, config: null, matches });
    const result = await runDoiIntent(ctx, form({ intent: 'search-journal', query: 'OpenNotes' }));
    expect(result).toEqual({ matches });
    expect(vi.mocked(searchSiteJournals).mock.calls[0][1]).toEqual({
      siteId: ctx.site.id,
      query: 'OpenNotes',
    });
  });

  it('answers a generated journal DOI', async () => {
    vi.mocked(generateJournalDoi).mockResolvedValue({
      ok: true,
      config: null,
      doi: '10.62329/kfbw3816',
    });
    const result = await runDoiIntent(ctx, form({ intent: 'generate-journal-doi' }));
    expect(result).toEqual({ doi: '10.62329/kfbw3816' });
    expect(vi.mocked(generateJournalDoi).mock.calls[0][1]).toEqual({ siteId: ctx.site.id });
  });

  it('answers the journals Crossref has when a save is refused for them', async () => {
    const matches = [
      {
        title: 'Coastal Ecology Letters',
        doi: '10.55120/coastal-ecol',
        issnElectronic: '2768-4512',
        issnPrint: null,
        takenByOtherSite: false,
      },
    ];
    vi.mocked(updateJournal).mockResolvedValue({
      ok: false,
      status: 409,
      error: 'Crossref already has a journal with ISSN 2768-4512.',
      field: 'journalIds',
      matches,
    });
    const result = (await runDoiIntent(ctx, form({ intent: 'update-journal' }))) as Rejection & {
      data: { matches?: unknown };
    };
    expect(result.init.status).toBe(409);
    expect(result.data).toEqual({
      error: 'Crossref already has a journal with ISSN 2768-4512.',
      field: 'journalIds',
      matches,
    });
  });

  it('removes the journal', async () => {
    vi.mocked(removeJournal).mockResolvedValue({ ok: true, config: null });
    const result = await runDoiIntent(ctx, form({ intent: 'remove-journal' }));
    expect(result).toEqual({ info: 'Journal removed. This Site is a General Site again.' });
    expect(vi.mocked(removeJournal).mock.calls[0][1]).toEqual({
      siteId: 'site-a',
      actor: expect.anything(),
    });
  });
});
