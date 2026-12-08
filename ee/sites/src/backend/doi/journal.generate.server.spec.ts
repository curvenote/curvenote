// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ generateFreeDoi: vi.fn() }));
vi.mock('../registration/doi.server.js', () => ({ generateFreeDoi: mocks.generateFreeDoi }));
vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { makeDeps, row, wroteNothing } from './testing.js';
import { generateJournalDoi } from './journal.generate.server.js';

describe('generateJournalDoi', () => {
  test('answers a free DOI under Curvenote’s prefix, writing nothing', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(
      row({ mode: 'CURVENOTE_PREFIX', prefix: '10.62329', status: 'ACTIVE' }),
    );
    mocks.generateFreeDoi.mockResolvedValue('10.62329/kfbw3816');
    expect(await generateJournalDoi(deps, { siteId: 'site-a' })).toEqual({
      ok: true,
      config: null,
      doi: '10.62329/kfbw3816',
    });
    expect(mocks.generateFreeDoi).toHaveBeenCalledWith(prisma, '10.62329');
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('answers a failure, not a throw, when no free DOI turns up', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(
      row({ mode: 'CURVENOTE_PREFIX', prefix: '10.62329', status: 'ACTIVE' }),
    );
    mocks.generateFreeDoi.mockRejectedValueOnce(new Error('no free DOI'));
    expect(await generateJournalDoi(deps, { siteId: 'site-a' })).toEqual({
      ok: false,
      status: 409,
      error: "Couldn't generate a free journal DOI. Try again.",
    });
  });

  test('refuses a Site on its own prefix', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(row({ prefix: '10.55120' }));
    expect(await generateJournalDoi(deps, { siteId: 'site-a' })).toEqual({
      ok: false,
      status: 403,
      error: "Only Sites on Curvenote's prefix can generate a journal DOI.",
    });
  });

  test('answers stale when the Site has no DOI settings', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(null);
    expect(await generateJournalDoi(deps, { siteId: 'site-a' })).toMatchObject({
      ok: false,
      status: 409,
    });
  });
});
