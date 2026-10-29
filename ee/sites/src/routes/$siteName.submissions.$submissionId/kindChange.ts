type KindChangeInput = {
  inCollection: boolean;
  allow: boolean;
  canUpdateCollection: boolean;
};

type KindChangePlan =
  { ok: true; allowInCollection: boolean } | { ok: false; status: 400 | 403; error: string };

export function planKindChange({
  inCollection,
  allow,
  canUpdateCollection,
}: KindChangeInput): KindChangePlan {
  if (inCollection) {
    return { ok: true, allowInCollection: false };
  }
  if (!allow) {
    return { ok: false, status: 400, error: 'Selected kind is not in collection' };
  }
  if (!canUpdateCollection) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission to change this collection.',
    };
  }
  return { ok: true, allowInCollection: true };
}
