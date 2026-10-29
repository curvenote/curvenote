import { DOI_CONTENT_TYPE, DOI_CONTENT_TYPE_LABELS } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import { siteDoiContentTypes } from '../../backend/doi/contentTypes.js';
import type { EligibleKindDTO } from '../../backend/doi/types.js';

/** Ticked on a Journal Site before the admin picks a type. Never sent: Save waits for a type. */
const TYPE_NOT_CHOSEN = '';

export type KindDraftValue = DoiContentType | typeof TYPE_NOT_CHOSEN | null;

/** Kind id -> the DOI content type the form will save; null is not eligible. */
export type KindMappingDraft = Record<string, KindDraftValue>;

export function draftFromKinds(kinds: EligibleKindDTO[]): KindMappingDraft {
  return Object.fromEntries(kinds.map((kind) => [kind.id, kind.doiContentType]));
}

/** On a General Site Preprint is the only type, so ticking picks it. */
export function setEligible(
  draft: KindMappingDraft,
  kindId: string,
  eligible: boolean,
  journalSite: boolean,
): KindMappingDraft {
  if (!eligible) {
    return { ...draft, [kindId]: null };
  }
  return { ...draft, [kindId]: journalSite ? TYPE_NOT_CHOSEN : DOI_CONTENT_TYPE.PREPRINT };
}

export function rowProblem(
  value: KindDraftValue,
  journalSite: boolean,
): 'no_type' | 'no_journal' | null {
  if (value === TYPE_NOT_CHOSEN) {
    return 'no_type';
  }
  if (value === DOI_CONTENT_TYPE.JOURNAL_ARTICLE && !journalSite) {
    return 'no_journal';
  }
  return null;
}

export function canSave(
  kinds: EligibleKindDTO[],
  draft: KindMappingDraft,
  journalSite: boolean,
): boolean {
  return kinds.every((kind) => rowProblem(draft[kind.id] ?? null, journalSite) === null);
}

/** A saved Journal Article on a Site without a journal stays listed, disabled, so the row shows it. */
export function typeOptions(
  journalTitle: string | null,
  value: KindDraftValue,
): { value: DoiContentType; label: string; disabled: boolean }[] {
  const offered = siteDoiContentTypes(journalTitle !== null && journalTitle !== '');
  const types =
    value === DOI_CONTENT_TYPE.JOURNAL_ARTICLE && !offered.includes(value)
      ? [...offered, value]
      : offered;
  return types.map((type) => ({
    value: type,
    label:
      type === DOI_CONTENT_TYPE.JOURNAL_ARTICLE && journalTitle
        ? `${DOI_CONTENT_TYPE_LABELS[type]} · ${journalTitle}`
        : DOI_CONTENT_TYPE_LABELS[type],
    disabled: !offered.includes(type),
  }));
}

/** A kind the draft does not know yet, e.g. one created in another tab, counts as not eligible. */
export function isDraftDirty(kinds: EligibleKindDTO[], draft: KindMappingDraft): boolean {
  return kinds.some((kind) => (draft[kind.id] ?? null) !== kind.doiContentType);
}

/** The `kinds` field the action parses: only the rows the admin changed. */
export function draftToField(kinds: EligibleKindDTO[], draft: KindMappingDraft): string {
  return JSON.stringify(
    kinds.flatMap((kind) => {
      const value = draft[kind.id] ?? null;
      return value === TYPE_NOT_CHOSEN || value === kind.doiContentType
        ? []
        : [{ kindId: kind.id, doiContentType: value }];
    }),
  );
}

/** Changes whenever the saved mapping does, so a form keyed by it reseeds its draft. */
export function savedMappingKey(kinds: EligibleKindDTO[]): string {
  return kinds.map((kind) => `${kind.id}=${kind.doiContentType ?? ''}`).join(',');
}
