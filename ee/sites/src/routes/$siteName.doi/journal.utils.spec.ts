// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import {
  draftFromJournal,
  foundForField,
  initialJournalPath,
  isJournalDraftDirty,
  lookupStatus,
  resetWhenIdle,
  savedAsFound,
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

describe('journal setup helpers', () => {
  it('shows a journal saved from Crossref as found', () => {
    expect(savedAsFound({ ...journal, crossrefKnown: true })).toEqual({
      title: 'Elemental Microscopy',
      doi: '10.69761/EM',
      issnElectronic: null,
      issnPrint: null,
    });
    expect(savedAsFound({ ...journal, crossrefKnown: false })).toBeNull();
    expect(savedAsFound(null)).toBeNull();
  });
});

describe('opening path', () => {
  it('opens a new modal on "registered", a saved one on the path it was saved with', () => {
    expect(initialJournalPath(null)).toBe('registered');
    expect(initialJournalPath({ ...journal, crossrefKnown: true })).toBe('registered');
    expect(initialJournalPath({ ...journal, crossrefKnown: false })).toBe('new');
  });
});

describe('foundForField', () => {
  const found = {
    title: 'Elemental Microscopy',
    doi: '10.69761/em',
    issnElectronic: null,
    issnPrint: null,
  };

  it('keeps the found journal while the field names the same DOI', () => {
    expect(foundForField(found, '10.69761/em')).toBe(found);
    expect(foundForField(found, 'https://doi.org/10.69761/EM')).toBe(found);
  });

  it('drops it once the field names another DOI, or none', () => {
    expect(foundForField(found, '10.69761/other')).toBeNull();
    expect(foundForField(found, '10.69761')).toBeNull();
    expect(foundForField(found, '')).toBeNull();
  });

  it('has nothing to keep without a found journal', () => {
    expect(foundForField(null, '10.69761/em')).toBeNull();
  });
});

describe('lookupStatus', () => {
  const found = {
    title: 'Elemental Microscopy',
    doi: '10.69761/EM',
    issnElectronic: null,
    issnPrint: null,
  };
  const base = {
    busy: false,
    data: undefined,
    submitted: '10.69761/EM',
    doiField: '10.69761/EM',
    journal: null,
  };

  it('is loading while the lookup runs', () => {
    expect(lookupStatus({ ...base, busy: true, data: { found } })).toEqual({ kind: 'loading' });
  });

  it('answers the found journal while the field names it', () => {
    expect(lookupStatus({ ...base, data: { found } })).toEqual({ kind: 'found', journal: found });
    expect(lookupStatus({ ...base, data: { found }, doiField: '10.69761/other' })).toEqual({
      kind: 'idle',
    });
  });

  it('says Crossref has no journal at the DOI looked up', () => {
    expect(lookupStatus({ ...base, data: { found: null } })).toEqual({
      kind: 'missing',
      message: 'Crossref has no journal at 10.69761/EM.',
    });
  });

  it('marks a DOI error as invalid, and any other error as unchecked', () => {
    expect(lookupStatus({ ...base, data: { error: 'Bad DOI.', field: 'doi' } })).toEqual({
      kind: 'invalid',
      message: 'Bad DOI.',
    });
    expect(lookupStatus({ ...base, data: { error: 'Crossref is unavailable.' } })).toEqual({
      kind: 'unavailable',
      message: 'Crossref is unavailable.',
    });
  });

  it('forgets a miss or an error once the field names another DOI', () => {
    const edited = { ...base, doiField: '10.69761/EMX' };
    expect(lookupStatus({ ...edited, data: { found: null } })).toEqual({ kind: 'idle' });
    expect(lookupStatus({ ...edited, data: { error: 'Bad DOI.', field: 'doi' } })).toEqual({
      kind: 'idle',
    });
  });

  it('shows a journal saved from Crossref as found before any lookup', () => {
    const saved = { ...found, abbrevTitle: '', crossrefKnown: true };
    expect(lookupStatus({ ...base, submitted: null, journal: saved })).toEqual({
      kind: 'found',
      journal: found,
    });
    expect(
      lookupStatus({ ...base, submitted: null, journal: { ...saved, crossrefKnown: false } }),
    ).toEqual({ kind: 'idle' });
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
