// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { EligibleKindDTO } from '../../backend/doi/types.js';
import {
  draftFromKinds,
  draftToField,
  isDraftDirty,
  savedMappingKey,
  setEligible,
  canSave,
  rowProblem,
  typeOptions,
} from './eligibleKinds.utils.js';

const kinds: EligibleKindDTO[] = [
  { id: 'kind-article', title: 'Article', doiContentType: null, publishedCount: 0 },
  { id: 'kind-blog', title: 'Blog', doiContentType: 'PREPRINT', publishedCount: 0 },
];

describe('eligible kinds draft', () => {
  it('starts from the saved values and is not dirty', () => {
    const draft = draftFromKinds(kinds);
    expect(draft).toEqual({ 'kind-article': null, 'kind-blog': 'PREPRINT' });
    expect(isDraftDirty(kinds, draft)).toBe(false);
  });

  it('checking a kind picks Preprint on a General Site, unchecking clears it', () => {
    const checked = setEligible(draftFromKinds(kinds), 'kind-article', true, false);
    expect(checked['kind-article']).toBe('PREPRINT');
    expect(isDraftDirty(kinds, checked)).toBe(true);
    expect(isDraftDirty(kinds, setEligible(checked, 'kind-article', false, false))).toBe(false);
  });

  it('checking a kind on a Journal Site waits for a type, and Save waits too', () => {
    const checked = setEligible(draftFromKinds(kinds), 'kind-article', true, true);
    expect(rowProblem(checked['kind-article'], true)).toBe('no_type');
    expect(canSave(kinds, checked, true)).toBe(false);
    expect(canSave(kinds, { ...checked, 'kind-article': 'JOURNAL_ARTICLE' }, true)).toBe(true);
  });

  it('flags Journal Article on a Site without a journal', () => {
    const saved = [
      {
        id: 'kind-article',
        title: 'Article',
        doiContentType: 'JOURNAL_ARTICLE' as const,
        publishedCount: 0,
      },
    ];
    expect(rowProblem('JOURNAL_ARTICLE', false)).toBe('no_journal');
    expect(canSave(saved, draftFromKinds(saved), false)).toBe(false);
    expect(canSave(saved, { 'kind-article': 'PREPRINT' }, false)).toBe(true);
  });

  it('never sends a kind still waiting for a type', () => {
    const draft = setEligible(draftFromKinds(kinds), 'kind-article', true, true);
    expect(JSON.parse(draftToField(kinds, draft))).toEqual([]);
  });

  it('offers Journal Article with the journal title only on a Journal Site', () => {
    expect(typeOptions('Elemental Microscopy', 'PREPRINT')).toEqual([
      { value: 'PREPRINT', label: 'Preprint', disabled: false },
      {
        value: 'JOURNAL_ARTICLE',
        label: 'Journal Article · Elemental Microscopy',
        disabled: false,
      },
    ]);
    expect(typeOptions(null, 'PREPRINT')).toEqual([
      { value: 'PREPRINT', label: 'Preprint', disabled: false },
    ]);
    expect(typeOptions(null, 'JOURNAL_ARTICLE')).toEqual([
      { value: 'PREPRINT', label: 'Preprint', disabled: false },
      { value: 'JOURNAL_ARTICLE', label: 'Journal Article', disabled: true },
    ]);
  });

  it('treats a kind missing from the draft as not eligible', () => {
    const added = [
      ...kinds,
      { id: 'kind-new', title: 'New', doiContentType: null, publishedCount: 0 },
    ];
    expect(isDraftDirty(added, draftFromKinds(kinds))).toBe(false);
  });

  it('writes only the kinds the admin changed into the form field', () => {
    const draft = setEligible(draftFromKinds(kinds), 'kind-article', true, false);
    expect(JSON.parse(draftToField(kinds, draft))).toEqual([
      { kindId: 'kind-article', doiContentType: 'PREPRINT' },
    ]);
  });

  it('keys the saved mapping by each kind and its content type', () => {
    const saved = savedMappingKey(kinds);
    expect(savedMappingKey(kinds)).toBe(saved);
    expect(savedMappingKey([{ ...kinds[0], doiContentType: 'PREPRINT' }, kinds[1]])).not.toBe(
      saved,
    );
    expect(savedMappingKey([kinds[0]])).not.toBe(saved);
  });
});
