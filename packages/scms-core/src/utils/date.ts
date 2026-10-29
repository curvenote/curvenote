/**
 * Converts a Date object to a YYYY-MM-DD string format
 */
export function hyphenatedFromDate(date: Date): string {
  const year = date.getFullYear().toString();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a Date object to its UTC calendar day, YYYY-MM-DD
 */
export function utcDayFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Converts a YYYY-MM-DD string to a Date object
 */
export function hyphenatedToDate(date: string): Date {
  if (!date.match(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)) {
    return new Date(date);
  }
  const year = Number(date.split('-')[0]);
  const month = Number(date.split('-')[1]) - 1;
  const day = Number(date.split('-')[2]);
  return new Date(year, month, day);
}

/**
 * Inclusive upper bound expressed as the start of the next day, so
 * `date < toExclusiveDateUpperBound(to)` matches all timestamps within `to`.
 * Built from UTC components so it never depends on the server timezone —
 * the comparison happens against ISO-string columns that always sort
 * chronologically by lexicographic order.
 */
export function toExclusiveDateUpperBound(toIsoDate: string): string {
  const next = new Date(`${toIsoDate}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const day = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
