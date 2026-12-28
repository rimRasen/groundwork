/**
 * The questions about a sheet that wasn't clear, as a form, and the answers in it (M17.6,
 * docs/design/sheets.md). Pure.
 *
 * Names in the form: `a0` for the first thing that is asked. Its value is a cell, or one of
 * `all`, `other` (then `a0.other` has the typed cells), `blank` and `absent`. A sign-off has
 * `a0.initials` and `a0.date` instead.
 */
import { placeOf, readingsOf, type SheetChoice } from "@groundwork/core";
import type { ApiError } from "@/api";

export type Unclear = NonNullable<ApiError["unclear"]>;
export type AskedQuestion = Unclear["questions"][number];
export type Asks = AskedQuestion["asks"][number];
type Saying = Unclear["around"][number];
export type Problem = { at: number; why: "missing" | "address" | "twice" };

/** These are one cell of a row. Other parts can go on over several cells. */
const ONE_CELL = ["trial_balance", "unreconciled"];
export const canHaveSeveral = ({ wants, about }: Asks) =>
  wants === "value" && !ONE_CELL.includes(about);

const ADDRESS = /^[A-Z]{1,3}[1-9]\d{0,6}$/;

export function answersIn(question: AskedQuestion, form: FormData): SheetChoice[] | Problem {
  const answers: SheetChoice[] = [];
  for (const [at, asked] of question.asks.entries()) {
    const answer = answerTo(question, asked, `a${at}`, form);
    if (typeof answer === "string") return { at, why: answer };
    if (answer.wants === "column" && answers.some((one) => isSameColumn(one, answer))) {
      return { at, why: "twice" };
    }
    answers.push(answer);
  }
  return answers;
}

function answerTo(
  { candidates }: AskedQuestion,
  asked: Asks,
  name: string,
  form: FormData,
): SheetChoice | Problem["why"] {
  const { about, wants } = asked;
  const what = { about, wants };
  const value = form.get(name);
  if (value === "absent") return { ...what, absent: true };
  if (wants === "lines") return { ...what, cells: form.getAll(name).map(String) };
  if (asked.isSignOff && wants === "value") {
    const initials = cellsAt(`${name}.initials`, form);
    const date = cellsAt(`${name}.date`, form);
    if (typeof initials === "string") return initials;
    if (typeof date === "string") return date;
    if (initials.length > 1 || date.length > 1) return "address";
    return { ...what, cells: [initials[0] ?? null, date[0] ?? null] };
  }
  if (value === null) return "missing";
  if (wants === "sheet" || wants === "setting") return { ...what, option: String(value) };
  if (value === "all") return { ...what, cells: candidates.map(({ cell }) => cell) };
  const cells = cellsAt(name, form);
  if (typeof cells === "string") return cells;
  if (cells.length > 1 && !canHaveSeveral(asked)) return "address";
  return { ...what, cells };
}

function cellsAt(name: string, form: FormData): string[] | Problem["why"] {
  const value = form.get(name);
  if (value === null) return "missing";
  if (value === "blank") return [];
  if (value !== "other") return [String(value)];
  const typed = String(form.get(`${name}.other`) ?? "")
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter(Boolean);
  const isFine = typed.length > 0 && typed.every((cell) => ADDRESS.test(cell));
  return isFine ? [...new Set(typed)] : "address";
}

const columnIn = (choice: SheetChoice) =>
  "cells" in choice && choice.cells[0] ? placeOf(choice.cells[0]).column : undefined;
const isSameColumn = (a: SheetChoice, b: SheetChoice) =>
  columnIn(a) !== undefined && columnIn(a) === columnIn(b);

const MOST_VALUES = 3;
/** The first values under a header: two columns with the same header differ in them. */
export function valuesBelow(around: Saying[], cell: string) {
  const { row, column } = placeOf(cell);
  return around
    .filter((one) => placeOf(one.cell).column === column && placeOf(one.cell).row > row)
    .slice(0, MOST_VALUES)
    .map(({ value }) => value);
}

/** What stands in the row of this cell, from left to right. */
export const rowText = (around: Saying[], cell: string) =>
  around.filter((one) => placeOf(one.cell).row === placeOf(cell).row).map(({ value }) => value);

/** The two ways to read a date, and which day this one would be. Dots and slashes mean the same
 * to the reader, so nobody is asked about them. */
export function dateChoices(written: string) {
  const { day, month } = readingsOf(written);
  const dayFirst = written.includes(".") ? "day.month.year" : "day/month/year";
  return [
    { option: dayFirst, order: "day", means: day },
    { option: "month/day/year", order: "month", means: month },
  ] as const;
}
