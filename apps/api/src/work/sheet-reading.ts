/**
 * From an uploaded file to a workpaper that can be stored (M17.5, docs/design/sheets.md): in our
 * template, or in any layout with the firm's words and the answers of the person who uploads it.
 * Whatever stays open is asked, and then nothing is stored. Pure.
 */
import {
  looksLikeOurs,
  type OpenQuestion,
  OUR_SETTINGS,
  readSheetWith,
  type SheetChoice,
  SheetChoiceSchema,
  type SheetReading,
  type SheetWords,
  type StoredAnswer,
  stillSaid,
  storedSheet,
  type WorkpaperContent,
} from "@groundwork/core";
import { z } from "zod";
import { AppError } from "../errors.js";
import { asTemplate, type FileSheet, notTheTemplate } from "./excel.js";

/** Each answer makes the reader start again, so there can't be any number of them. */
const MOST_ANSWERS = 30;
/** How many cells that nobody could place come with the questions. */
const MOST_UNUSED = 2_000;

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

type Asked = {
  questions: OpenQuestion[];
  sheet: string | null;
  so_far: Extract<SheetReading["answer"], { answer: "ask" }>["so_far"] | null;
  unused: { cell: string; value: string | number | null }[];
};
type Read =
  | { kind: "read"; content: WorkpaperContent }
  /** `unknown`: not one word of the firm's is where a table could begin. */
  | ({ kind: "ask" | "unknown" } & Asked)
  | { kind: "refused"; why: string };

function finished(read: Read): WorkpaperContent {
  if (read.kind === "read") return read.content;
  if (read.kind === "refused") {
    throw new AppError("sheet_unreadable", 422, undefined, { why: read.why });
  }
  const { questions, sheet, so_far: soFar, unused } = read;
  throw new AppError("sheet_unclear", 422, undefined, {
    ...{ questions, sheet, soFar, unused: unused.slice(0, MOST_UNUSED) },
  });
}

function readAny(
  sheets: FileSheet[],
  words: SheetWords,
  { answers = [], earlier = [] }: ToRead,
): Read {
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
    return { kind, questions, sheet: sheet.name, so_far, unused };
  }
  const used = sheetAnswer ? [{ choice: sheetAnswer, said: [] }, ...reading.used] : reading.used;
  const content = storedSheet(sheet.cells, { ...reading, used }, sheet.name);
  if (!content) throw notTheTemplate([{ problem: "text_too_long" }]);
  return { kind: "read", content };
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
    ...{ kind: known.length > 0 ? "ask" : "unknown", sheet: null, so_far: null, unused: [] },
    questions: [
      {
        ...{ about: ["sheet"], why: "several_sheets", candidates: [], options },
        asks: [{ about: "sheet", wants: "sheet", from: "none", can_be_absent: false }],
      },
    ],
  };
}
