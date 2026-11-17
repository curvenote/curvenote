/**
 * One or two letters for a user without a photo: the first letter of their name's first and
 * last words, skipping punctuation, so "Local Admin (Everything)" is "LE".
 */
export function userInitials(name: string | null | undefined) {
  const letters = (name ?? '')
    .split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((letter): letter is string => !!letter);
  if (!letters.length) return '?';
  const first = letters[0];
  const last = letters.length > 1 ? letters[letters.length - 1] : '';
  return (first + last).toUpperCase();
}

/** Backgrounds for initials, each dark enough for white text in either theme. */
const AVATAR_COLORS = [
  'bg-violet-700',
  'bg-sky-700',
  'bg-emerald-700',
  'bg-amber-700',
  'bg-rose-700',
  'bg-indigo-700',
  'bg-teal-700',
  'bg-fuchsia-700',
];

/** A user's initials background, the same for them everywhere: picked from their id. */
export function userAvatarColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
