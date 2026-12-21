export type CalendarBounds = {
  /** First month the calendar shows, and the first year its year dropdown offers. */
  startMonth: Date;
  /** Last month the calendar shows, and the last year its year dropdown offers. */
  endMonth: Date;
  disabled: { after: Date };
};

/** Calendar props for picking a past date: months from January of `fromYear`, no future days. */
export function pastDateCalendarBounds(fromYear: number, now: Date = new Date()): CalendarBounds {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    startMonth: new Date(fromYear, 0, 1),
    endMonth: today,
    disabled: { after: today },
  };
}
