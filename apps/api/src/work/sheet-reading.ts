/**
 * From an uploaded file to a workpaper that can be stored (M17.5, docs/design/sheets.md): in our
 * template, or in any layout with the firm's words and the answers of the person who uploads it.
 * Whatever stays open is asked, and then nothing is stored. Pure.
 */
import {
  type Asked,
  cellName,
  isSignOff,
  looksLikeOurs,
  type OpenQuestion,
  OUR_SETTINGS,
  placeOf,
  readSheetWith,
  type SheetCell,
  type SheetChoice,
  SheetChoiceSchema,
  type SheetReading,
  type SheetWords,
  type StoredAnswer,
  stillSaid,
  storedSheet,
  valueAt,
  type WorkpaperContent,
} from "@groundwork/core";
import { z } from "zod";
import { AppError } from "../errors.js";
import { asTemplate, type FileSheet, notTheTemplate } from "./excel.js";

/** Each answer makes the reader start again, so there can't be any number of them. */
const MOST_ANSWERS = 30;
/** How many cells that nobody could place come with the questions, and how many around them. */
const MOST_CELLS = 2_000;
/** With so many rows above and below, people find the place of a question on their sheet. */
const ROWS_AROUND = 3;
const MOST_LETTERS = 200;

/** The fields of a form that say how to read its file. */
export const HowToRead = {
  /** The page can ask questions and draw any layout. Without it only our template is taken. */
  anyLayout: z.stringbool().optional(),
  /** JSON: the answers to earlier questions about this file. */
  answers: z
    .string()
    .max(40_000)
    .transform((text, context) => {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        context.addIssue({ code: "custom", message: "not JSON" });
        return z.NEVER;
      }
    })
    .pipe(z.array(SheetChoiceSchema).max(MOST_ANSWERS))
    .optional(),
};

export type ToRead = {
  anyLayout?: boolean | undefined;
  answers?: SheetChoice[] | undefined;
  /** The firm's words, if it stored any. */
  words?: SheetWords | undefined;
  /** What was answered about the version before. */
  earlier?: StoredAnswer[] | undefined;
  /** Those answers don't count any more: one of them was wrong. */
  askAgain?: boolean | undefined;
};

export type CellSaying = { cell: string; value: string | number | null };
/** An open question, with the firm's word for each part it is about (M17.6). */
export type AskedQuestion = Omit<OpenQuestion, "asks"> & {
  asks: (Asked & {
    word?: string | undefined;
    /** Its value has two cells: the initials and the date. */
    isSignOff: boolean;
  })[];
};

export function readUpload(sheets: FileSheet[], how: ToRead): WorkpaperContent {
  const { words, anyLayout = false } = how;
  const template = asTemplate(sheets);
  if (!words) {
    if (template.ok) return template.workpaper;
    if (!anyLayout) throw notTheTemplate(template.issues);
    return finished(readAny(sheets, OUR_SETTINGS.words, how));
  }

  // The firm's words come first, so that a sheet they can read is never taken for our template
  // with other dates or another direction of its difference.
  const read = readAny(sheets, words, how);
  if (read.kind === "read" && (anyLayout || looksLikeOurs(read.content))) return finished(read);
  const { difference_is, dates } = OUR_SETTINGS.words;
  const meansTheSame =
    (words.difference_is ?? difference_is) === difference_is && (words.dates ?? dates) === dates;
  const isOnlyTemplate = read.kind === "refused" || read.kind === "unknown";
  if (template.ok && (isOnlyTemplate || (!anyLayout && meansTheSame))) return template.workpaper;
  if (!anyLayout) throw notTheTemplate(template.ok ? [] : template.issues);
  return finished(read);
}

type Unclear = {
  questions: AskedQuestion[];
  /** What stands around the first question, by rows, so that people recognise the place. */
  around: CellSaying[];
  sheet: string | null;
  so_far: Extract<SheetReading["answer"], { answer: "ask" }>["so_far"] | null;
  unused: CellSaying[];
};
type Read =
  | { kind: "read"; content: WorkpaperContent }
  /** `unknown`: not one word of the firm's is where a table could begin. */
  | ({ kind: "ask" | "unknown" } & Unclear)
  | { kind: "refused"; why: string };

function finished(read: Read): WorkpaperContent {
  if (read.kind === "read") return read.content;
  if (read.kind === "refused") {
    throw new AppError("sheet_unreadable", 422, undefined, { why: read.why });
  }
  const { questions, around, sheet, so_far: soFar, unused } = read;
  throw new AppError("sheet_unclear", 422, undefined, {
    ...{ questions, around, sheet, soFar, unused: unused.slice(0, MOST_CELLS) },
  });
}

function readAny(
  sheets: FileSheet[],
  words: SheetWords,
  { answers = [], askAgain = false, ...how }: ToRead,
): Read {
  const earlier = askAgain ? [] : (how.earlier ?? []);
  const chosen = chooseSheet(sheets, words, answers, earlier);
  if ("kind" in chosen) return chosen;
  const { sheet, isUnknown, sheetAnswer } = chosen;
  if (sheet.isCut) throw new AppError("file_too_large", 413);

  const isAbout = (one: SheetChoice) => (other: SheetChoice) =>
    one.about === other.about && one.wants === other.wants;
  const now = answers.filter((one) => one !== sheetAnswer);
  const before = earlier
    .filter((one) => one.choice.wants !== "sheet" && stillSaid(sheet.cells, one))
    .map(({ choice }) => choice)
    .filter((choice) => !now.some(isAbout(choice)));
  const reading = readSheetWith(sheet.cells, words, [...now, ...before]);
  // An answer that nobody asked for changes nothing, and whoever sends it has to know.
  if (reading.left.some((one) => now.includes(one))) throw wrongAnswer();
  const { answer } = reading;
  if (answer.answer === "refused") return { kind: "refused", why: answer.why };
  if (answer.answer === "ask") {
    const { questions, so_far, unused } = answer;
    const isStillUnknown = isUnknown && reading.used.length === 0;
    const kind = isStillUnknown ? "unknown" : "ask";
    const [first] = questions;
    return {
      ...{ kind, sheet: sheet.name, so_far, unused },
      questions: questions.map((one) => withWords(one, words)),
      around: first ? cellsAround(sheet.cells, first, so_far.table?.header_row) : [],
    };
  }
  const used = sheetAnswer ? [{ choice: sheetAnswer, said: [] }, ...reading.used] : reading.used;
  const content = storedSheet(sheet.cells, { ...reading, used }, sheet.name);
  if (!content) throw notTheTemplate([{ problem: "text_too_long" }]);
  return { kind: "read", content };
}

function withWords(question: OpenQuestion, words: SheetWords): AskedQuestion {
  const { parts, columns, others } = words;
  const all: Record<string, string[] | undefined> = {
    ...{ ...others.parts, ...others.signoffs, ...others.columns, ...parts, ...columns },
  };
  const asks = question.asks.map((asked) => ({
    ...asked,
    word: all[asked.about]?.[0],
    isSignOff: isSignOff(asked.about, words),
  }));
  return { ...question, asks };
}

/** The filled cells near the candidates of a question, with the headers of the table. */
function cellsAround(
  cells: SheetCell[][],
  { candidates }: OpenQuestion,
  header: number | undefined,
): CellSaying[] {
  const rows = new Set(header ? [header] : []);
  for (const { cell } of candidates) {
    const { row } = placeOf(cell);
    for (let near = row - ROWS_AROUND; near <= row + ROWS_AROUND; near++) rows.add(near);
  }
  return [...rows]
    .sort((a, b) => a - b)
    .flatMap((row) =>
      (cells[row - 1] ?? []).flatMap((_, column) => {
        const cell = cellName({ row, column: column + 1 });
        const value = valueAt(cells, cell);
        if (value === null || value === "") return [];
        return [{ cell, value: typeof value === "string" ? value.slice(0, MOST_LETTERS) : value }];
      }),
    )
    .slice(0, MOST_CELLS);
}

const wrongAnswer = () => new AppError("invalid_input", 422, undefined, { fields: ["answers"] });

type Chosen = { sheet: FileSheet; isUnknown: boolean; sheetAnswer?: SheetChoice };

/** The one sheet that can be a workpaper. If there are several, a person has to say. */
function chooseSheet(
  sheets: FileSheet[],
  words: SheetWords,
  answers: SheetChoice[],
  earlier: StoredAnswer[],
): Chosen | Read {
  const tried = sheets
    .filter(({ isHidden }) => !isHidden)
    .map((sheet) => {
      const { answer } = readSheetWith(sheet.cells, words, []);
      const [question] = answer.answer === "ask" ? answer.questions : [];
      return { sheet, answer, isUnknown: question?.why === "unknown_header" };
    });
  const known = tried.filter(({ answer, isUnknown }) => answer.answer !== "refused" && !isUnknown);
  const possible = known.length > 0 ? known : tried.filter(({ isUnknown }) => isUnknown);
  const [first, ...more] = possible;
  if (!first) {
    const [refused] = tried;
    const why = refused?.answer.answer === "refused" ? refused.answer.why : "no_table";
    return { kind: "refused", why };
  }
  const isSheet = (choice: SheetChoice) => choice.wants === "sheet";
  const named = answers.find(isSheet);
  if (more.length === 0) {
    if (named) throw wrongAnswer();
    return first;
  }
  const options = possible.map(({ sheet }) => sheet.name);
  const before = earlier.map(({ choice }) => choice).find(isSheet);
  for (const choice of [named, before]) {
    if (!choice || !("option" in choice)) continue;
    const found = possible.find(({ sheet }) => sheet.name === choice.option);
    if (found) return { ...found, sheetAnswer: choice };
  }
  if (named) throw wrongAnswer();
  return {
    ...{ kind: known.length > 0 ? "ask" : "unknown", sheet: null, so_far: null },
    ...{ unused: [], around: [] },
    questions: [
      {
        ...{ about: ["sheet"], why: "several_sheets", candidates: [], options },
        asks: [
          {
            ...{ about: "sheet", wants: "sheet", from: "none", can_be_absent: false },
            isSignOff: false,
          },
        ],
      },
    ],
  };
}
