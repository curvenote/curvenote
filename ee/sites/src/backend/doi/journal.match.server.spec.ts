// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { makeDeps } from './testing.js';
import { journalMatches } from './journal.match.server.js';

const config = { site_id: 'site-a', prefix: '10.55120' };
const coastal = {
  title: 'Coastal Ecology Letters',
  doi: '10.55120/cel',
  issnElectronic: '2768-4512',
  issnPrint: null,
};

describe('journalMatches', () => {
  test('offers a journal no other Site holds, under the Site’s prefix', async () => {
    const { deps } = makeDeps();
    expect(await journalMatches(deps, config, [coastal])).toEqual([
      { ...coastal, takenByOtherSite: false },
    ]);
  });

  test('marks a journal with a DOI whose ISSN another Site holds', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiContainer.findFirst.mockImplementation(async ({ where }) =>
      where.OR ? { id: 'journal-b' } : null,
    );
    expect(await journalMatches(deps, config, [coastal])).toMatchObject([
      { takenByOtherSite: true },
    ]);
  });

  test('marks a journal DOI outside the Site’s prefix', async () => {
    const { deps } = makeDeps();
    expect(await journalMatches(deps, config, [{ ...coastal, doi: '10.1155/cel' }])).toMatchObject([
      { outsidePrefix: true },
    ]);
  });
});
