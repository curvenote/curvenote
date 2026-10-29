import { formatDate, ui, utcDayFromDate } from '@curvenote/scms-core';

/** Earliest publication year offered in publication-date calendar dropdowns. */
export const PUBLICATION_DATE_CALENDAR_FROM_YEAR = 1990;

const PUBLICATION_DATE_DISPLAY_FORMAT = 'd MMMM yyyy';

const CALENDAR_DAY = /^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$/;

function calendarDay(date: string): string {
  if (CALENDAR_DAY.test(date)) {
    return date;
  }
  const instant = new Date(date);
  return Number.isNaN(instant.getTime()) ? date : utcDayFromDate(instant);
}

/**
 * Formats a publication date as a calendar day. A timestamp shows its UTC day, so every viewer
 * sees the same day whatever their timezone.
 */
export function formatPublicationDate(date: string): string {
  return formatDate(calendarDay(date), PUBLICATION_DATE_DISPLAY_FORMAT);
}

/**
 * Calendar props for picking a publication date: year dropdown span plus no
 * future days (publication dates cannot be after today).
 */
export function publicationDateCalendarBounds(now: Date = new Date()) {
  return ui.pastDateCalendarBounds(PUBLICATION_DATE_CALENDAR_FROM_YEAR, now);
}
