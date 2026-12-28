/** Dates on a sheet. 01/08/2027 is a day in January or in August, and only the firm knows which. */
import type { SheetWords } from "./words.js";

type Order = "day" | "month";
export const orderOf = (form: SheetWords["dates"]): Order | undefined =>
  form && (form.startsWith("day") ? "day" : "month");

function iso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal && year >= 1000 ? date.toISOString().slice(0, 10) : null;
}

/** What a date written in numbers means, read day first and month first. Null: no such day. */
export function readingsOf(text: string): Record<Order, string | null> {
  const yearFirst = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (yearFirst) {
    const [year, month, day] = yearFirst.slice(1).map(Number) as [number, number, number];
    const only = iso(year, month, day);
    return { day: only, month: only };
  }
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  if (!match) return { day: null, month: null };
  const [first, second, year] = match.slice(1).map(Number) as [number, number, number];
  return { day: iso(year, second, first), month: iso(year, first, second) };
}

export function isDate(text: string): boolean {
  const { day, month } = readingsOf(text);
  return day !== null || month !== null;
}

/** A real date of Excel has no written form of its own: it gets the firm's. */
export function written(date: string, form: SheetWords["dates"]): string {
  const [year = "", month = "", day = ""] = date.split("-");
  if (!form) return date;
  return form.replace("year", year).replace("month", month).replace("day", day);
}
