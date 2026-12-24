/**
 * Days and months as text, "2026-12-08" and "2026-12", always in UTC
 * (docs/design/api.md). As text they compare and sort by time.
 */
export type Day = string;
export type Month = string;
/** Both days are part of it, from midnight to midnight. */
export type Days = { from: Day; to: Day };

const DAY = 24 * 60 * 60 * 1000;

export const dayOf = (moment: Date): Day => moment.toISOString().slice(0, 10);
export const monthOf = (day: Day): Month => day.slice(0, 7);

export function addMonths(month: Month, by: number): Month {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return monthOf(dayOf(new Date(Date.UTC(year, number - 1 + by, 1))));
}

/** The last month that is completely over. */
export const lastFinishedMonth = (now: Date): Month => addMonths(monthOf(dayOf(now)), -1);

/** This many days, with today as the last one. */
export const lastDays = (now: Date, count: number): Days => ({
  from: dayOf(new Date(now.getTime() - (count - 1) * DAY)),
  to: dayOf(now),
});

/** From the first day of one month to the last day of another, or of the same one. */
export const wholeMonths = (from: Month, to: Month = from): Days => ({
  from: `${from}-01`,
  to: dayOf(new Date(Date.parse(`${addMonths(to, 1)}-01`) - DAY)),
});
