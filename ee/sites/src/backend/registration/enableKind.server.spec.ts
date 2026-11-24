// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DOI_CONTENT_TYPE } from '@curvenote/scms-core';
import type { DoiDeps } from '../doi/types.js';
import { updateKindMapping } from '../doi/kinds.server.js';
import { NOT_FOUND } from './errors.js';
import { enableKindForRegistration } from './enableKind.server.js';

vi.mock('../doi/kinds.server.js', () => ({ updateKindMapping: vi.fn() }));

const actor = { userId: 'user-1', canManageDoiRoles: false };
const findFirst = vi.fn();
const deps = { prisma: { submission: { findFirst } }, creds: {} } as unknown as DoiDeps;
const input = {
  siteId: 'site-a',
  submissionId: 'sub-1',
  actor,
  contentType: DOI_CONTENT_TYPE.PREPRINT,
};

describe('enableKindForRegistration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateKindMapping).mockResolvedValue({ ok: true, config: null });
  });

  it("reads the kind of the site's submission", async () => {
    findFirst.mockResolvedValue({ kind: { id: 'kind-1', doi_content_type: null } });
    await enableKindForRegistration(deps, input);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'sub-1', site_id: 'site-a' },
      select: { kind: { select: { id: true, doi_content_type: true } } },
    });
  });

  it('turns DOIs on for a kind without a type', async () => {
    findFirst.mockResolvedValue({ kind: { id: 'kind-1', doi_content_type: null } });
    expect(await enableKindForRegistration(deps, input)).toEqual({ ok: true });
    expect(updateKindMapping).toHaveBeenCalledWith(deps, {
      siteId: 'site-a',
      actor,
      kinds: [{ kindId: 'kind-1', doiContentType: DOI_CONTENT_TYPE.PREPRINT }],
    });
  });

  it.each([DOI_CONTENT_TYPE.PREPRINT, DOI_CONTENT_TYPE.JOURNAL_ARTICLE])(
    'leaves a kind that already has a type (%s) to the registration start',
    async (doiContentType) => {
      findFirst.mockResolvedValue({ kind: { id: 'kind-1', doi_content_type: doiContentType } });
      expect(await enableKindForRegistration(deps, input)).toEqual({ ok: true });
      expect(updateKindMapping).not.toHaveBeenCalled();
    },
  );

  it('turns DOIs on for a kind whose stored type is not a DOI type', async () => {
    findFirst.mockResolvedValue({ kind: { id: 'kind-1', doi_content_type: 'ARTICLE' } });
    expect(await enableKindForRegistration(deps, input)).toEqual({ ok: true });
    expect(updateKindMapping).toHaveBeenCalledWith(deps, {
      siteId: 'site-a',
      actor,
      kinds: [{ kindId: 'kind-1', doiContentType: DOI_CONTENT_TYPE.PREPRINT }],
    });
  });

  it('refuses a submission of another site', async () => {
    findFirst.mockResolvedValue(null);
    expect(await enableKindForRegistration(deps, input)).toBe(NOT_FOUND);
    expect(updateKindMapping).not.toHaveBeenCalled();
  });

  it('returns the failure when the kind write is refused', async () => {
    findFirst.mockResolvedValue({ kind: { id: 'kind-1', doi_content_type: null } });
    const refusal = { ok: false, status: 400, error: 'Needs a journal.' } as const;
    vi.mocked(updateKindMapping).mockResolvedValue(refusal);
    expect(await enableKindForRegistration(deps, input)).toBe(refusal);
  });
});
