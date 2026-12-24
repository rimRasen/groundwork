/** Dates, times, numbers and lists as text. Times are in the reader's own time zone. */
import type { TFunction } from "i18next";

/** The interface is in British English (D-009). */
const LOCALE = "en-GB";

/** "Today, 09:14", "Yesterday, 16:40", "4 December", "4 December 2025". */
export function whenChanged(t: TFunction, moment: string, now = new Date()): string {
  const date = new Date(moment);
  const time = date.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return t("work.today", { time });
  if (date.toDateString() === yesterday.toDateString()) return t("work.yesterday", { time });
  return dayOf(date, now);
}

/** "4 December", with the year when it isn't this one. */
export function dayOf(moment: string | Date, now = new Date()): string {
  const date = new Date(moment);
  const year = date.getFullYear() === now.getFullYear() ? {} : ({ year: "numeric" } as const);
  return date.toLocaleDateString(LOCALE, { day: "numeric", month: "long", ...year });
}

/** "4 December", for a day as the API names it: "2026-12-04", in UTC. */
export const utcDay = (day: string) =>
  new Date(day).toLocaleDateString(LOCALE, { day: "numeric", month: "long", timeZone: "UTC" });

/** "4 December 2026", for a day in a list that can go back years. */
export const utcDate = (day: string) =>
  new Date(day).toLocaleDateString(LOCALE, { dateStyle: "long", timeZone: "UTC" });

/** "October", or "Oct", for a month as the API names it: "2026-10". */
export const monthName = (month: string, style: "long" | "short" = "long") =>
  new Date(`${month}-01`).toLocaleDateString(LOCALE, { month: style, timeZone: "UTC" });

/** "October 2026", for a month as the API names it: "2026-10". */
export const monthAndYear = (month: string) =>
  new Date(`${month}-01`).toLocaleDateString(LOCALE, {
    ...{ month: "long", year: "numeric", timeZone: "UTC" },
  });

/** Every digit a spreadsheet would show, with thousands separators. */
export const amount = (value: number) =>
  value.toLocaleString(LOCALE, { maximumSignificantDigits: 15 });

/** "B11, B12 and B13" */
export const listOf = (items: string[]) => new Intl.ListFormat(LOCALE).format(items);

/** "4 December 2026", for text that is still read, or printed, in another year. */
export const fullDate = (moment: string | Date) =>
  new Date(moment).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });

/** "4 December 2026, 09:14" */
export const dateAndTime = (moment: string | number | Date) =>
  `${fullDate(new Date(moment))}, ${new Date(moment).toLocaleTimeString(LOCALE, {
    ...{ hour: "2-digit", minute: "2-digit" },
  })}`;
