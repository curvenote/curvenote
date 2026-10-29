import type { SubmissionEditorCollection, SubmissionEditorKind } from './types.js';

export type AttributeChangeOption = {
  id: string;
  label: string;
  badge?: string;
  notice?: string;
  confirmLabel?: string;
};

export type AttributeChangeFetcherOutcome = 'pending' | 'success' | 'error';

type AttributeChangeItem = {
  id: string;
  name: string;
  content?: { title?: string };
};

export function buildAttributeChangeOptions(items: AttributeChangeItem[]): AttributeChangeOption[] {
  return items
    .map((item) => ({
      id: item.id,
      label: item.content?.title ?? item.name,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}

export function getCollectionTitle(collection: SubmissionEditorCollection): string {
  return collection.content?.title ?? collection.name;
}

export function isKindInCollection(collection: SubmissionEditorCollection, kindId: string) {
  return collection.kinds.some((kind) => kind.id === kindId);
}

type KindChangeOptionsInput = {
  siteKinds: SubmissionEditorKind[];
  collection: SubmissionEditorCollection;
  canAllowKinds: boolean;
};

export function buildKindChangeOptions({
  siteKinds,
  collection,
  canAllowKinds,
}: KindChangeOptionsInput): AttributeChangeOption[] {
  const collectionTitle = getCollectionTitle(collection);
  const candidates = canAllowKinds ? siteKinds : collection.kinds;
  return buildAttributeChangeOptions(candidates).map((option) => {
    if (isKindInCollection(collection, option.id)) {
      return option;
    }
    return {
      ...option,
      badge: `Not in ${collectionTitle}`,
      notice: `${option.label} will be allowed in ${collectionTitle} from now on, for every new submission. You can undo this in the collection settings.`,
      confirmLabel: 'Allow and change kind',
    };
  });
}

export function getOptimisticNameOrTitle(
  formData: FormData | undefined,
  ...fallbacks: (string | undefined)[]
): string | undefined {
  const fromForm = formData?.get('name_or_title');
  if (typeof fromForm === 'string' && fromForm.length > 0) {
    return fromForm;
  }

  for (const fallback of fallbacks) {
    if (fallback) {
      return fallback;
    }
  }

  return undefined;
}

export function resolveCollectionChangeOutcome(
  data: { error?: string; collection?: { id: string } } | undefined,
): AttributeChangeFetcherOutcome {
  if (!data) {
    return 'pending';
  }
  if (data.error) {
    return 'error';
  }
  if (data.collection) {
    return 'success';
  }
  return 'pending';
}

export function resolveKindChangeOutcome(
  data: { error?: string; kindId?: string } | undefined,
): AttributeChangeFetcherOutcome {
  if (!data) {
    return 'pending';
  }
  if (data.error) {
    return 'error';
  }
  if (data.kindId) {
    return 'success';
  }
  return 'pending';
}

export type FetcherIdleDialogAction = {
  closeDialog: boolean;
  clearAwaiting: boolean;
};

export function getFetcherIdleDialogAction(
  awaitingResult: boolean,
  prevFetcherState: string,
  currentFetcherState: string,
  outcome: AttributeChangeFetcherOutcome,
): FetcherIdleDialogAction | null {
  if (!awaitingResult || prevFetcherState === 'idle' || currentFetcherState !== 'idle') {
    return null;
  }

  if (outcome === 'success') {
    return { closeDialog: true, clearAwaiting: true };
  }

  if (outcome === 'error') {
    return { closeDialog: false, clearAwaiting: true };
  }

  return null;
}
