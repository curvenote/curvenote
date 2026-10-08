export function makePrivateWarning({
  wasPrivate,
  makePrivate,
  liveDoiCount,
}: {
  wasPrivate: boolean;
  makePrivate: boolean;
  liveDoiCount: number;
}): string | null {
  if (wasPrivate || !makePrivate || liveDoiCount === 0) return null;
  return liveDoiCount === 1
    ? 'Making this Site private breaks its registered DOI: readers who follow it will see "not found". Continue?'
    : `Making this Site private breaks its ${liveDoiCount} registered DOIs: readers who follow them will see "not found". Continue?`;
}
