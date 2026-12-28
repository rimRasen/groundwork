/**
 * A person's answers to the reader's questions (M17.5, docs/design/sheets.md), also where no word
 * can help: two columns both headed "Amount", a header row that nobody knows. The reader applies
 * them itself, and only where it has just asked.
 */
import { z } from "zod";
import type { Question } from "./answer.js";
import { cellName, type Place, placeOf } from "./grid.js";
import { SHEET_COLUMNS, SHEET_SIGNOFFS, type SheetWords } from "./words.js";

/**
 * What an answer has to say.
 * - `sheet`, `setting`: one of the options.
 * - `header_row`, `total`: one cell of that row.
 * - `column`: one cell of that column, for each column the question is about.
 * - `lines`: those of the candidates that are lines. The others are sums.
 * - `label`: the one that is this part's label.
 * - `value`: the cells of the value, none if it is blank. For a sign-off the initials and the
 *   date, null for one that is blank. For the legend its marks.
 * - `correction`: nothing. The sheet has to be corrected and uploaded again.
 */
export const WANTS = [
  ...(["sheet", "setting", "header_row", "total", "column", "lines"] as const),
  ...(["label", "value", "correction"] as const),
] as const;
export type Wants = (typeof WANTS)[number];

const MOST_CELLS = 100;
const about = z.string().min(1).max(100);
const wants = z.enum(WANTS);
const cell = z.string().regex(/^[A-Z]{1,3}[1-9]\d{0,6}$/);
export const SheetChoiceSchema = z.union([
  z.strictObject({ about, wants, cells: z.array(cell.nullable()).max(MOST_CELLS) }),
  /** This sheet has no such part or column. */
  z.strictObject({ about, wants, absent: z.literal(true) }),
  z.strictObject({ about, wants, option: z.string().max(200) }),
]);
export type SheetChoice = z.infer<typeof SheetChoiceSchema>;

/** One thing a question leaves open, and which answers fit it. */
export type Asked = {
  about: string;
  wants: Wants;
  /** Which cells an answer can name. */
  from: "candidates" | "any_cell" | "none";
  can_be_absent: boolean;
};

/** What has to be answered for this question. */
export function askedOf(question: Question, words: SheetWords): Asked[] {
  const { why, about } = question;
  const one = (
    name: string,
    wants: Wants,
    from: Asked["from"] = "candidates",
    can_be_absent = false,
  ): Asked => ({ about: name, wants, from, can_be_absent });
  const columns = new Set<string>([...SHEET_COLUMNS, ...Object.keys(words.others.columns)]);
  const inTable = about.filter((name) => columns.has(name));

  if (why === "several_sheets") return [one("sheet", "sheet", "none")];
  if (why === "date_order") return [one("dates", "setting", "none")];
  if (why === "difference_sign") return [one("difference_is", "setting", "none")];
  if (why === "not_a_number") return about.map((name) => one(name, "correction", "none"));
  if (why === "line_or_sum") return [one("lines", "lines")];
  if (why === "unknown_header") return [one("table", "header_row", "any_cell")];
  if (about.includes("table")) return [one("table", "header_row")];
  if (about[0] === "totals") return [one("totals", "total")];
  if (inTable.length > 0) {
    // Below a blank header, the values are in a column that no candidate has to name.
    const from = why === "unclear_value" ? "any_cell" : "candidates";
    return inTable.map((name) => one(name, "column", from, true));
  }
  const [name = ""] = about;
  if (why === "several_labels") return [one(name, "label", "candidates", true)];
  return [one(name, "value", "any_cell", true)];
}

/** Whether this answer is one to what is asked, on this sheet. */
export function fits(
  choice: SheetChoice,
  { about, wants, from, can_be_absent }: Asked,
  { candidates, options = [] }: Question,
  rows: number,
): boolean {
  if (choice.about !== about || choice.wants !== wants) return false;
  if ("absent" in choice) return can_be_absent;
  if ("option" in choice) return options.includes(choice.option);
  if (from === "none") return false;
  const named = choice.cells.filter((name) => name !== null);
  const offered = new Set(candidates.map(({ cell }) => cell));
  const isThere = (name: string) =>
    from === "any_cell" ? placeOf(name).row <= rows : offered.has(name);
  if (new Set(named).size < named.length || !named.every(isThere)) return false;
  if (wants === "lines") return named.length === choice.cells.length;
  if (wants !== "value") return choice.cells.length === 1 && named.length === 1;
  const isRow = about === "trial_balance" || about === "unreconciled";
  if (isRow) return choice.cells.length <= 1 && named.length === choice.cells.length;
  // Which parts are sign-offs, the caller knows: only they have blanks among their cells.
  return true;
}

export const isSignOff = (name: string, words: SheetWords) =>
  SHEET_SIGNOFFS.some((one) => one === name) || name in words.others.signoffs;

/** The answers as the steps of reading ask for them. */
export type Choices = {
  /** The cells an answer names. Undefined without an answer. */
  cells: (about: string, wants: Wants) => (Place | null)[] | undefined;
  isAbsent: (about: string) => boolean;
  /** An answer says that this cell belongs to a value, whatever stands in it. */
  isValue: (place: Place) => boolean;
};

export function choicesOf(choices: readonly SheetChoice[]): Choices {
  const cells = new Map<string, (Place | null)[]>();
  const absent = new Set<string>();
  const values = new Set<string>();
  for (const choice of choices) {
    if ("absent" in choice) absent.add(choice.about);
    if (!("cells" in choice)) continue;
    cells.set(
      `${choice.wants} ${choice.about}`,
      choice.cells.map((name) => (name === null ? null : placeOf(name))),
    );
    if (choice.wants === "value") for (const name of choice.cells) if (name) values.add(name);
  }
  return {
    cells: (about, wants) => cells.get(`${wants} ${about}`),
    isAbsent: (about) => absent.has(about),
    isValue: (place) => values.size > 0 && values.has(cellName(place)),
  };
}

/** The firm's words, with what a person said about this sheet's differences and dates. */
export function withSettings(words: SheetWords, choices: readonly SheetChoice[]): SheetWords {
  const settings = choices.flatMap((choice) =>
    choice.wants === "setting" && "option" in choice ? [[choice.about, choice.option]] : [],
  );
  return settings.length === 0 ? words : { ...words, ...Object.fromEntries(settings) };
}
