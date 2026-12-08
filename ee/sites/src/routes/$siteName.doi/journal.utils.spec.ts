// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import {
  draftFromJournal,
  isJournalDraftDirty,
  issnSummary,
  journalKey,
  withSavedJournal,
  resetWhenIdle,
  searchStatus,
} from './journal.utils.js';

const journal = {
  title: 'Elemental Microscopy',
  abbrevTitle: 'EM',
  doi: '10.69761/EM',
  issnElectronic: null,
  issnPrint: null,
  crossrefKnown: false,
};

describe('journal draft', () => {
  it('starts empty without a journal', () => {
    expect(draftFromJournal(null)).toEqual({
      title: '',
      abbrevTitle: '',
      doi: '',
      issnElectronic: '',
      issnPrint: '',
    });
  });

  it('is dirty only when a field differs, ignoring outer spaces', () => {
    const draft = draftFromJournal(journal);
    expect(isJournalDraftDirty(journal, draft)).toBe(false);
    expect(isJournalDraftDirty(journal, { ...draft, title: ' Elemental Microscopy ' })).toBe(false);
    expect(isJournalDraftDirty(journal, { ...draft, abbrevTitle: 'E.M.' })).toBe(true);
  });
});

describe('resetWhenIdle', () => {
  it('clears the old result of an idle fetcher', () => {
    const fetcher = { state: 'idle' as const, reset: vi.fn() };
    resetWhenIdle(fetcher);
    expect(fetcher.reset).toHaveBeenCalledOnce();
  });

  it.each(['submitting', 'loading'] as const)(
    'leaves a %s fetcher alone, so its request is not aborted',
    (state) => {
      const fetcher = { state, reset: vi.fn() };
      resetWhenIdle(fetcher);
      expect(fetcher.reset).not.toHaveBeenCalled();
    },
  );
});

describe('searchStatus', () => {
  const match = {
    title: 'OpenNotes: Journal of Small Open Research Notes',
    doi: '10.62329/ntcn7423',
    issnElectronic: null,
    issnPrint: null,
    takenByOtherSite: false,
  };

  it('is loading while the search runs', () => {
    expect(searchStatus({ busy: true, data: { matches: [match] } })).toEqual({ kind: 'loading' });
  });

  it('is idle before any answer', () => {
    expect(searchStatus({ busy: false, data: undefined })).toEqual({ kind: 'idle' });
  });

  it('lists the matches Crossref answered', () => {
    expect(searchStatus({ busy: false, data: { matches: [match] } })).toEqual({
      kind: 'results',
      matches: [match],
    });
  });

  it('reads an error about the typed DOI as invalid', () => {
    const data = { error: 'The journal DOI must use your prefix 10.62329.', field: 'doi' as const };
    expect(searchStatus({ busy: false, data })).toEqual({ kind: 'invalid', message: data.error });
  });

  it('reads any other error as Crossref unavailable', () => {
    const data = { error: 'Crossref is unavailable, try again later. Nothing was saved.' };
    expect(searchStatus({ busy: false, data })).toEqual({
      kind: 'unavailable',
      message: data.error,
    });
  });
});

describe('issnSummary', () => {
  it('says nothing when Crossref has no ISSN', () => {
    expect(issnSummary({ issnElectronic: null, issnPrint: null })).toBeNull();
  });

  it('names both ISSNs', () => {
    expect(issnSummary({ issnElectronic: '2049-3630', issnPrint: '0317-8471' })).toBe(
      'ISSN 2049-3630 (electronic) · 0317-8471 (print)',
    );
  });

  it('names the only ISSN', () => {
    expect(issnSummary({ issnElectronic: null, issnPrint: '0317-8471' })).toBe(
      'ISSN 0317-8471 (print)',
    );
  });
});

describe('withSavedJournal', () => {
  const crossrefJournal = { ...journal, crossrefKnown: true };
  const saved = {
    title: 'Elemental Microscopy',
    doi: '10.69761/EM',
    issnElectronic: null,
    issnPrint: null,
    takenByOtherSite: false,
  };
  const other = { ...saved, title: 'Elemental Microscopy Letters', doi: '10.69761/eml' };

  it('lists a journal saved from Crossref first when the search did not return it', () => {
    expect(withSavedJournal([other], crossrefJournal)).toEqual([saved, other]);
  });

  it('keeps the search result when it is the saved journal, whatever the DOI case', () => {
    const found = { ...saved, doi: '10.69761/em' };
    expect(withSavedJournal([found], crossrefJournal)).toEqual([found]);
  });

  it('adds nothing for a journal saved without Crossref', () => {
    expect(withSavedJournal([other], journal)).toEqual([other]);
    expect(withSavedJournal([other], null)).toEqual([other]);
  });

  describe('journalKey', () => {
    it('is the journal DOI when there is one', () => {
      expect(
        journalKey({ doi: '10.55120/coastal-ecol', issnElectronic: '2768-4512', issnPrint: null }),
      ).toBe('10.55120/coastal-ecol');
    });

    it('is the ISSN for a journal without DOI', () => {
      expect(journalKey({ doi: null, issnElectronic: null, issnPrint: '2768-4512' })).toBe(
        '2768-4512',
      );
    });
  });
});
