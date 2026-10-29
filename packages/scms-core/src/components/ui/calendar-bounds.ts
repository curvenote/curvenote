export type CalendarBounds = {
  fromDate: Date;
  fromYear: number;
  toYear: number;
  toDate: Date;
  disabled: { after: Date };
};

/** Calendar props for picking a past date: years from `fromYear`, no future days. */
export function pastDateCalendarBounds(fromYear: number, now: Date = new Date()): CalendarBounds {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    fromDate: new Date(fromYear, 0, 1),
    fromYear,
    toYear: now.getFullYear(),
    toDate: today,
    disabled: { after: today },
  };
}
