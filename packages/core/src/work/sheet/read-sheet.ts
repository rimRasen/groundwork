/**
 * Reads any firm's workpaper by its labels (M17.2; docs/research/second-firm.md). It finds the
 * parts wherever they stand and says in which cells. A wrong reading would coach a junior about a
 * mistake they didn't make, so whatever the cells leave open is a question, never a best guess.
 * What people answer goes back in through `readSheetWith` (M17.5).
 */
import type { FoundDate, Question, SheetAnswer, SheetParts } from "./answer.js";
import { readField, readLegend, readSignOff } from "./blocks.js";
import { type Asked, askedOf, fits, isSignOff, type SheetChoice, withSettings } from "./choices.js";
import { orderOf, readingsOf } from "./dates.js";
import { asText, type Desk, deskFor } from "./desk.js";
import { cellName, columnName, placeOf, type SheetCell } from "./grid.js";
import { labelsOf } from "./labels.js";
import { answerOf, unusedCells } from "./result.js";
import {
  askForNumbers,
  askForShifted,
  askForSums,
  lineRows,
  readLines,
  readTotals,
  readTrialBalance,
  readUnreconciled,
} from "./rows.js";
import { headerRows, perhapsHeaders, readTable, type Table } from "./table.js";
import { DATE_FORMS, DIFFERENCES, SHEET_COLUMNS, type SheetWords } from "./words.js";

const NOTHING: SheetParts = {
  ...{ client: null, title: null, reference: null, period_end: null },
  ...{ objective: null, conclusion: null, preparer: null, reviewer: null },
  ...{ table: null, lines: [], totals: null, trial_balance: null, unreconciled: null },
  ...{ legend: null, others: {}, other_signoffs: {} },
};

/** `cells[0]` is row 1, and each row begins with column A. Missing cells count as empty. */
export function readSheet(
  cells: SheetCell[][],
  firmWords: SheetWords,
  choices: readonly SheetChoice[] = [],
): SheetAnswer {
  const words = withSettings(firmWords, choices);
  const desk = deskFor(cells, words, choices);
  const [header, ...more] = headerRows(desk);
  if (header === undefined) return { answer: "refused", why: "no_table" };
  if (more.length > 0) {
    const candidates = [header, ...more].map((row) =>
      desk.show({ row, column: desk.grid.filled(row)[0] ?? 1 }),
    );
    desk.ask({ about: ["table"], why: "several_labels", candidates });
    return answerOf(desk, NOTHING, []);
  }

  const table = readTable(desk, words, header);
  const labels = labelsOf(desk, table, words);
  const sheet = { desk, labels, table };
  const hasAmounts = table.columns.has("per_client") || table.columns.has("per_audit");
  // Unless a question is open that may be about just these columns.
  if (desk.questions.length === 0) {
    if (!table.columns.has("description")) return { answer: "refused", why: "no_table" };
    if (!hasAmounts) return { answer: "refused", why: "no_amounts" };
  }
  const lines = lineRows(sheet, words);
  if (table.total !== undefined && lines.length === 0)
    return { answer: "refused", why: "no_lines" };

  askForNumbers(sheet, lines);
  askForShifted(sheet, lines);
  askForSums(sheet, words);
  const field = (name: string) => readField(sheet, name);
  const signOff = (name: string) => readSignOff(sheet, name);
  const { others } = words;
  const workpaper: SheetParts = {
    ...{ client: field("client"), title: field("title"), reference: field("reference") },
    period_end: withMeaning(field("period_end")),
    ...{ objective: field("objective"), conclusion: field("conclusion") },
    ...{ preparer: signOff("preparer"), reviewer: signOff("reviewer") },
    table: tableOf(table),
    lines: readLines(sheet, lines),
    totals: readTotals(sheet),
    trial_balance: readTrialBalance(sheet),
    unreconciled: readUnreconciled(sheet),
    legend: readLegend(sheet),
    others: allFound(others.parts, field),
    other_signoffs: allFound(others.signoffs, signOff),
  };
  understandDates(desk, workpaper, cells, words);
  if (table.columns.has("difference") && !words.difference_is) {
    desk.ask({
      about: ["difference"],
      why: "difference_sign",
      candidates: [],
      options: DIFFERENCES,
    });
  }
  const isMissing = (name: string) => !table.columns.has(name);
  const missing = [...SHEET_COLUMNS, ...Object.keys(others.columns)].filter(isMissing);
  return answerOf(desk, workpaper, [...labels.notFound, ...missing]);
}

export type OpenQuestion = Question & { asks: Asked[] };
/** What came of a sheet and the answers to its questions. */
export type SheetReading = {
  answer: Exclude<SheetAnswer, { answer: "ask" }> | AskAnswer;
  /** The answers that were asked for, in the order they counted, with what the cells said. */
  used: { choice: SheetChoice; said: Question["candidates"] }[];
  /** The others. The sheet asks nothing that they answer. */
  left: SheetChoice[];
  /** The direction of the difference and the order of dates that this sheet was read with. */
  settings: Pick<SheetWords, "difference_is" | "dates">;
};
type AskAnswer = Omit<Extract<SheetAnswer, { answer: "ask" }>, "questions"> & {
  questions: OpenQuestion[];
};

/**
 * Reads a sheet with a person's answers. After each one it reads again, because an answer can
 * settle other questions or raise a new one. So an answer counts only where it was asked for:
 * nobody can move a part that the reader is sure about.
 */
export function readSheetWith(
  cells: SheetCell[][],
  words: SheetWords,
  choices: readonly SheetChoice[],
): SheetReading {
  const used: SheetReading["used"] = [];
  let left = [...choices];
  for (;;) {
    const chosen = used.map(({ choice }) => choice);
    const answer = readOrAsk(cells, words, chosen);
    const { difference_is, dates } = withSettings(words, chosen);
    const rest = { used, left, settings: { difference_is, dates } };
    if (answer.answer !== "ask") return { answer, ...rest };
    const questions = answer.questions.map((one) => ({ ...one, asks: askedOf(one, words) }));
    const [next] = left.flatMap((choice) => {
      const question = questions.find((one) =>
        one.asks.some((asked) => fits(choice, asked, one, cells.length) && hasForm(choice, words)),
      );
      return question ? [{ choice, said: whatWasSaid(cells, choice, question) }] : [];
    });
    if (!next) return { answer: { ...answer, questions }, ...rest };
    used.push(next);
    left = left.filter((choice) => choice !== next.choice);
  }
}

/** What a cell says, as answers and questions repeat it. */
export const valueAt = (cells: SheetCell[][], cell: string) => {
  const { row, column } = placeOf(cell);
  const value = cells[row - 1]?.[column - 1] ?? null;
  return typeof value === "number" ? value : value === null ? null : asText(value).trim();
};

/** The cells an answer rests on. Which rows are lines is a choice among all that were offered,
 * and so is "none of them". */
function whatWasSaid(cells: SheetCell[][], choice: SheetChoice, { candidates }: Question) {
  if ("option" in choice) return [];
  const named = "cells" in choice ? choice.cells.filter((cell) => cell !== null) : [];
  const isAmongAll = named.length === 0 || choice.wants === "lines";
  const all = isAmongAll ? candidates.map(({ cell }) => cell) : named;
  return all.map((cell) => ({ cell, value: valueAt(cells, cell) }));
}

/** Whether every cell that an earlier answer rests on still says the same. */
export const stillSaid = (cells: SheetCell[][], { said }: SheetReading["used"][number]) =>
  said.every(({ cell, value }) => valueAt(cells, cell) === value);

/** Initials and date are two cells, of which each can be blank. No other part has blanks. */
function hasForm(choice: SheetChoice, words: SheetWords): boolean {
  if (choice.wants !== "value" || !("cells" in choice)) return true;
  if (isSignOff(choice.about, words)) return choice.cells.length === 2;
  return !choice.cells.includes(null);
}

/** A sheet whose header has none of the firm's words can still be one: a person has to say. */
function readOrAsk(cells: SheetCell[][], words: SheetWords, used: SheetChoice[]): SheetAnswer {
  const answer = readSheet(cells, words, used);
  if (answer.answer !== "refused" || answer.why !== "no_table") return answer;
  const desk = deskFor(cells, words, used);
  if (headerRows(desk).length > 0) return answer;
  const question = perhapsHeaders(desk);
  return question
    ? {
        answer: "ask",
        questions: [question],
        so_far: NOTHING,
        not_found: [],
        unused: unusedCells(desk, NOTHING),
      }
    : answer;
}

function tableOf({ header, columns }: Table): SheetParts["table"] {
  const letters = [...columns].map(([name, column]) => [name, columnName(column)]);
  return { header_row: header, columns: Object.fromEntries(letters) };
}

function allFound<Part>(names: Record<string, unknown>, read: (name: string) => Part | null) {
  const found = Object.keys(names).map((name) => [name, read(name)] as const);
  return Object.fromEntries(found.filter((entry): entry is [string, Part] => entry[1] !== null));
}

const withMeaning = <Part>(part: Part | null) => part && { ...part, means: null };

/** Fills in which day each date means, or asks when the sheet and the firm's order disagree. */
function understandDates(
  desk: Desk,
  parts: SheetParts,
  cells: SheetCell[][],
  words: SheetWords,
): void {
  const signoffs = { preparer: parts.preparer, reviewer: parts.reviewer, ...parts.other_signoffs };
  const signed = Object.entries(signoffs).map(([name, part]) => [name, part?.date] as const);
  const dates = [["period_end", parts.period_end] as const, ...signed].flatMap(([name, found]) =>
    found ? [{ name, found }] : [],
  );
  const inExcel = realDates(cells);
  const written: { name: string; found: FoundDate }[] = [];
  for (const date of dates) {
    const real = inExcel.get(date.found.cell);
    if (real) date.found.means = real;
    else if (date.found.value !== null) written.push(date);
  }

  const order = orderOf(words.dates);
  const isOpen = ({ found }: { found: FoundDate }) => {
    const { day, month } = readingsOf(asText(found.value));
    if (!order) return day !== null && month !== null && day !== month;
    return order === "day" ? !day && month !== null : !month && day !== null;
  };
  const open = written.filter(isOpen);
  if (open.length > 0) {
    const question: Question = {
      ...{ about: written.map(({ name }) => name), why: "date_order", options: DATE_FORMS },
      candidates: open.map(({ found: { cell, value } }) => ({ cell, value })),
    };
    desk.ask(question);
    return;
  }
  for (const { found } of written) {
    const { day, month } = readingsOf(asText(found.value));
    found.means = order === "day" ? day : order === "month" ? month : (day ?? month);
  }
}

function realDates(cells: SheetCell[][]): Map<string, string> {
  const dates = new Map<string, string>();
  cells.forEach((cellsOfRow, i) => {
    cellsOfRow?.forEach((cell, j) => {
      if (cell && typeof cell === "object")
        dates.set(cellName({ row: i + 1, column: j + 1 }), cell.date);
    });
  });
  return dates;
}
