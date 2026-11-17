/** The checks and formatting the My Account page shares with its tests. */

/** The longest display name: the same limit signup puts on it (`new-account`'s data step). */
export const NAME_MAX = 64;

export const USERNAME = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** What's wrong with a username, or null if nothing is (or it hasn't changed). */
export function usernameProblem(name: string, own: string | null): string | null {
  if (name === (own ?? '')) return null;
  if (name.length < 3) return 'At least 3 characters.';
  if (name.length > 40) return 'At most 40 characters.';
  if (!USERNAME.test(name))
    return 'Lowercase letters, numbers and hyphens only, not starting or ending with a hyphen.';
  return null;
}

/** What's wrong with a display name, or null if nothing is. */
export function displayNameProblem(name: string): string | null {
  if (!name.trim()) return 'Your name can’t be empty.';
  if (name.trim().length > NAME_MAX) return `At most ${NAME_MAX} characters.`;
  return null;
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const relativeFormat = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

export function relative(iso: string, now = Date.now()) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 86400],
    ['month', 30 * 86400],
    ['week', 7 * 86400],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relativeFormat.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}
