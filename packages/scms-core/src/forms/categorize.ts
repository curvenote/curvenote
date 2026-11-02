import type { StepCheck, StepRefusal } from './steps.js';

export type CategorizeKind = {
  id: string;
  name: string;
  title?: string;
};

export type CategorizeCollection = {
  id: string;
  name: string;
  title?: string;
  open: boolean;
  kinds: CategorizeKind[];
};

export type CategorizeChoice = {
  collectionId?: string;
  kindId?: string;
};

export type CategorizeOptions = {
  collections: CategorizeCollection[];
  kinds: CategorizeKind[];
  kindFixed: boolean;
  collectionId?: string;
  kindId?: string;
};

type CategorizeRefusal = StepRefusal;

export type CategorizeCheck = StepCheck;

export type CheckedChoice = { ok: true; choice: Required<CategorizeChoice> } | CategorizeRefusal;

type ChoiceCollection = Pick<CategorizeCollection, 'id' | 'open'> & { kinds: { id: string }[] };

function kindsForCollection<K>(collectionKinds: K[], siteKinds: K[]): K[] {
  return collectionKinds.length > 0 ? collectionKinds : siteKinds;
}

export function defaultCategorizeChoice(
  collections: ChoiceCollection[],
  siteKinds: { id: string }[],
): Required<CategorizeChoice> | undefined {
  const collection = collections.find((item) => item.open);
  const kind = collection && kindsForCollection(collection.kinds, siteKinds)[0];
  if (!collection || !kind) {
    return undefined;
  }
  return { collectionId: collection.id, kindId: kind.id };
}

export function categorizeLabel(item: { name: string; title?: string }): string {
  return item.title ?? item.name;
}

export function categorizeOptions(
  collections: CategorizeCollection[],
  siteKinds: CategorizeKind[],
  choice: CategorizeChoice,
): CategorizeOptions {
  const open = collections.filter((collection) => collection.open);
  const chosen = open.find((collection) => collection.id === choice.collectionId);
  const kinds = chosen ? kindsForCollection(chosen.kinds, siteKinds) : [];
  const kindFixed = kinds.length === 1;
  let kindId: string | undefined;
  if (kindFixed) {
    kindId = kinds[0].id;
  } else if (kinds.some((kind) => kind.id === choice.kindId)) {
    kindId = choice.kindId;
  }
  return { collections: open, kinds, kindFixed, collectionId: chosen?.id, kindId };
}

export function checkCategorizeChoice(
  collections: CategorizeCollection[],
  siteKinds: CategorizeKind[],
  { collectionId, kindId }: CategorizeChoice,
): CheckedChoice {
  if (!collectionId || !kindId) {
    return { ok: false, message: 'Pick a collection and a submission kind' };
  }
  const collection = collections.find((item) => item.id === collectionId);
  if (!collection) {
    return {
      ok: false,
      message: 'Pick a collection from the list',
    };
  }
  if (!collection.open) {
    return {
      ok: false,
      message: `${categorizeLabel(collection)} is closed now; pick another collection`,
    };
  }
  const kinds = kindsForCollection(collection.kinds, siteKinds);
  if (!kinds.some((kind) => kind.id === kindId)) {
    const kind = siteKinds.find((item) => item.id === kindId);
    return {
      ok: false,
      message: `${kind ? categorizeLabel(kind) : 'This kind'} isn't accepted in ${categorizeLabel(collection)}`,
    };
  }
  return { ok: true, choice: { collectionId, kindId } };
}
