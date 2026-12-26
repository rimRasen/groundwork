/** Sheets for the tests of the reader (M17.2): their cells, both firms' words, and what was read. */
import {
  type Cell,
  type SheetAnswer,
  type SheetCell,
  type SheetParts,
  type SheetWords,
  SheetWordsSchema,
  type WorkpaperContent,
} from "@groundwork/core";
import ExcelJS from "exceljs";
import { words as second } from "../scripts/second-firm-workpapers.js";

/** All cells of a sheet, with real dates as days. Uploads still read six columns (excel.ts). */
export async function cellsOf(file: string): Promise<SheetCell[][]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const [sheet] = book.worksheets;
  if (!sheet) throw new Error(`${file} has no sheet`);
  return Array.from({ length: sheet.rowCount }, (_, row) =>
    Array.from({ length: sheet.columnCount }, (_, column) => {
      const cell = sheet.getCell(row + 1, column + 1);
      if (cell.isMerged && cell.master.address !== cell.address) return null;
      // A formula counts as its result, as in excel-worker.mjs.
      const value = cell.formula ? (cell.result ?? null) : cell.value;
      if (value instanceof Date) return { date: value.toISOString().slice(0, 10) };
      if (typeof value === "string" || typeof value === "number") return value;
      if (value === null) return null;
      throw new Error(`${file} ${cell.address}: a kind of cell these tests don't know`);
    }),
  );
}

/** As an upload gives them to today's parser: six columns, and a date as text. */
export const forParser = (cells: SheetCell[][]): Cell[][] =>
  cells.map((row) =>
    row
      .slice(0, 6)
      .map((cell) =>
        cell && typeof cell === "object" ? cell.date.split("-").reverse().join(".") : cell,
      ),
  );

export const firstWords: SheetWords = SheetWordsSchema.parse({
  parts: {
    client: "Client",
    period_end: "Period end",
    reference: "Workpaper ref",
    title: "Title",
    objective: "Objective",
    preparer: "Prepared by",
    reviewer: "Reviewed by",
    totals: "Total",
    trial_balance: "Per trial balance",
    unreconciled: "Unreconciled difference",
    legend: "Tick mark legend",
    conclusion: "Conclusion",
  },
  columns: {
    description: "Description",
    source: "Source ref",
    per_client: "Per client",
    per_audit: "Per audit",
    difference: "Difference",
    tick: "Tick",
  },
  difference_is: "per_client - per_audit",
  dates: "day.month.year",
});

const { total, ...secondParts } = second.parts;
const { follow_up, partner_review, ...moreParts } = second.no_part_today;
export const secondWords: SheetWords = SheetWordsSchema.parse({
  parts: { ...secondParts, totals: total },
  columns: second.columns,
  others: { parts: moreParts, signoffs: { partner_review }, columns: { follow_up } },
  difference_is: second.difference_is,
  dates: second.dates,
});

/** Also the unfinished parts beside questions, which only a test may look at like this. */
export function readingOf(answer: SheetAnswer) {
  if (answer.answer === "refused") throw new Error(`refused: ${answer.why}`);
  return { ...answer, workpaper: answer.answer === "read" ? answer.workpaper : answer.so_far };
}

/** The parts in the structure of today's parser. Null where that needs a part that isn't there. */
export function asContent(parts: SheetParts): WorkpaperContent | null {
  const { client, period_end, reference, title, objective, conclusion, legend } = parts;
  const { preparer, reviewer, totals, trial_balance, unreconciled, lines } = parts;
  if (!client || !period_end || !reference || !title || !objective || !conclusion) return null;
  if (!legend || !preparer || !reviewer || !totals || !trial_balance || !unreconciled) return null;
  const text = (found?: { value: unknown }) => String(found?.value ?? "");
  const amount = (found?: { value: unknown } | null) =>
    typeof found?.value === "number" ? found.value : null;
  const signed = (part: typeof preparer) => ({
    initials: text(part.initials),
    date: text(part.date),
  });
  const amounts = (row: typeof totals | (typeof lines)[number]) => ({
    ...{ row: row.row, per_client: amount(row.per_client), per_audit: amount(row.per_audit) },
    ...{ difference: amount(row.difference), tick: text(row.tick) },
  });
  return {
    header: {
      ...{ client: text(client), period_end: text(period_end), reference: text(reference) },
      ...{ title: text(title), objective: text(objective) },
    },
    signoff: { preparer: signed(preparer), reviewer: signed(reviewer) },
    lines: lines.map((line) => ({
      ...amounts(line),
      ...{ description: text(line.description), source: text(line.source) },
    })),
    totals: amounts(totals),
    trial_balance: {
      ...{ row: trial_balance.row, reference: text(trial_balance.reference) },
      ...{ amount: amount(trial_balance.amount), tick: text(trial_balance.tick) },
    },
    unreconciled: { row: unreconciled.row, amount: amount(unreconciled.amount) },
    legend: legend.rows.map(({ row, symbol, meaning }) => ({
      ...{ row, symbol: text(symbol), meaning: text(meaning) },
    })),
    conclusion: { row: Number(conclusion.cell.replace(/\D/g, "")), text: text(conclusion) },
  };
}
