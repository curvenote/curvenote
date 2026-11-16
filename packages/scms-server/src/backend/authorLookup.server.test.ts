/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const lookups = vi.hoisted(() => ({
  fetchOrcidPerson: vi.fn(),
  searchOrcid: vi.fn(),
  searchOrcidById: vi.fn(),
  searchRor: vi.fn(),
}));

vi.mock('./orcidLookup.server.js', () => lookups);
vi.mock('./rorLookup.server.js', () => ({ searchRor: lookups.searchRor }));

import { answerAuthorLookup, isAuthorLookupIntent } from './authorLookup.server.js';

const carberry = '0000-0002-1825-0097';

function formWith(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    form.set(name, value);
  }
  return form;
}

describe('isAuthorLookupIntent', () => {
  it('knows the intents the author editor sends to look people and organizations up', () => {
    expect(
      ['fetch-orcid', 'search-orcid', 'search-orcid-by-id', 'search-ror'].every(
        isAuthorLookupIntent,
      ),
    ).toBe(true);
    expect(isAuthorLookupIntent('update-author-metadata')).toBe(false);
    expect(isAuthorLookupIntent(null)).toBe(false);
  });
});

describe('answerAuthorLookup', () => {
  beforeEach(() => {
    Object.values(lookups).forEach((lookup) => {
      lookup.mockReset();
    });
  });

  it('answers a ROR search with its hits, trimming the query', async () => {
    lookups.searchRor.mockResolvedValue([{ id: 'ror1', name: 'Harvard Medical School' }]);
    const answer = await answerAuthorLookup('search-ror', formWith({ q: ' Harvard ' }));
    expect(lookups.searchRor).toHaveBeenCalledWith('Harvard');
    expect(answer.data).toEqual({ results: [{ id: 'ror1', name: 'Harvard Medical School' }] });
  });

  it('answers an ORCID name search with its hits', async () => {
    lookups.searchOrcid.mockResolvedValue([{ orcid: carberry, name: 'Josiah Carberry' }]);
    const answer = await answerAuthorLookup('search-orcid', formWith({ q: 'Carberry' }));
    expect(lookups.searchOrcid).toHaveBeenCalledWith('Carberry');
    expect(answer.data).toEqual({ results: [{ orcid: carberry, name: 'Josiah Carberry' }] });
  });

  it('answers an ORCID iD search with its hits', async () => {
    lookups.searchOrcidById.mockResolvedValue([{ orcid: carberry, name: 'Josiah Carberry' }]);
    const answer = await answerAuthorLookup('search-orcid-by-id', formWith({ orcid: carberry }));
    expect(answer.data).toEqual({ results: [{ orcid: carberry, name: 'Josiah Carberry' }] });
  });

  it("answers an ORCID record with the person's name, email and affiliations", async () => {
    lookups.fetchOrcidPerson.mockResolvedValue({
      name: 'Josiah Carberry',
      orcid: carberry,
      email: 'jcarberry@brown.edu',
      affiliations: [{ name: 'Brown University' }],
    });
    const answer = await answerAuthorLookup('fetch-orcid', formWith({ orcid: carberry }));
    expect(answer.data).toEqual({
      name: 'Josiah Carberry',
      orcid: carberry,
      email: 'jcarberry@brown.edu',
      affiliations: [{ name: 'Brown University' }],
    });
  });

  it('says the ORCID record is missing when ORCID has none', async () => {
    lookups.fetchOrcidPerson.mockResolvedValue(null);
    const answer = await answerAuthorLookup('fetch-orcid', formWith({ orcid: carberry }));
    expect(answer.init?.status).toBe(404);
  });

  it('turns down an ORCID iD in the wrong format without asking ORCID', async () => {
    const answer = await answerAuthorLookup('search-orcid-by-id', formWith({ orcid: '1825-0097' }));
    expect(answer.init?.status).toBe(400);
    expect(lookups.searchOrcidById).not.toHaveBeenCalled();
  });
});
