/**
 * A workpaper in the firm's spreadsheet template (M3.6; data/firm/workpaper-standard.md,
 * section 1). The API reads it from an .xlsx file; a spreadsheet add-in can build the
 * same structure from the open sheet. Unfinished work is accepted: finding what is
 * missing is the checker's job. Only a sheet that isn't the template is refused.
 */
import { z } from "zod";
import { SheetLayoutSchema } from "./layout.js";

const text = z.string().max(5_000);
const amount = z.number().nullable();
/** The sheet row, so findings can point at cells. The columns are those of our template (see
 * COLUMNS), unless `layout` says otherwise: ask `placesOf` for a cell. */
const row = z.number().int().positive();
/** 0 when the sheet doesn't have this part, which only a layout of its own allows. */
const rowOfPart = z.number().int().nonnegative();
const signoff = z.strictObject({ initials: text, date: text });

export const WorkpaperContentSchema = z.strictObject({
  header: z.strictObject({
    client: text,
    period_end: text,
    reference: text,
    title: text,
    objective: text,
  }),
  signoff: z.strictObject({ preparer: signoff, reviewer: signoff }),
  lines: z
    .array(
      z.strictObject({
        row,
        description: text,
        source: text,
        per_client: amount,
        per_audit: amount,
        difference: amount,
        tick: text,
      }),
    )
    .min(1),
  totals: z.strictObject({
    row: rowOfPart,
    per_client: amount,
    per_audit: amount,
    difference: amount,
    tick: text,
  }),
  trial_balance: z.strictObject({ row: rowOfPart, reference: text, amount, tick: text }),
  unreconciled: z.strictObject({ row: rowOfPart, amount }),
  legend: z.array(z.strictObject({ row, symbol: text, meaning: text })),
  conclusion: z.strictObject({ row: rowOfPart, text }),
  /** Only for a sheet that isn't in our template (M17.5). */
  layout: SheetLayoutSchema.optional(),
});
export type WorkpaperContent = z.infer<typeof WorkpaperContentSchema>;

/** A cell's value. Dates arrive as text, dd.mm.yyyy. */
export type Cell = string | number | null;

export type TemplateIssue = {
  /** Missing when a whole section wasn't found. */
  cell?: string;
  problem: "label_expected" | "number_expected" | "section_missing" | "no_lines" | "text_too_long";
  expected?: string;
};

/** The table's columns, A to F. */
export const COLUMNS = [
  "Description",
  "Source ref",
  "Per client",
  "Per audit",
  "Difference",
  "Tick",
];
/** Column A of rows 1 to 7. */
const HEADER_LABELS = [
  "Client",
  "Period end",
  "Workpaper ref",
  "Title",
  "Objective",
  "Prepared by",
  "Reviewed by",
];
const TABLE_HEADER_ROW = 9;
const SECTIONS = [
  "Total",
  "Per trial balance",
  "Unreconciled difference",
  "Tick mark legend",
  "Conclusion",
] as const;

export type ParsedWorkpaper =
  | { ok: true; workpaper: WorkpaperContent }
  | { ok: false; issues: TemplateIssue[] };

/** `cells[0]` is row 1; each row holds columns A onwards. Missing cells count as empty. */
export function parseWorkpaper(cells: Cell[][]): ParsedWorkpaper {
  const issues: TemplateIssue[] = [];
  const name = (row: number, column: number) => `${String.fromCharCode(64 + column)}${row}`;
  const raw = (row: number, column: number) => cells[row - 1]?.[column - 1] ?? null;
  const string = (row: number, column: number) => String(raw(row, column) ?? "").trim();
  const number = (row: number, column: number) => {
    const value = raw(row, column);
    if (typeof value === "number") return value;
    if (string(row, column) !== "") {
      issues.push({ cell: name(row, column), problem: "number_expected" });
    }
    return null;
  };
  const isLabel = (row: number, column: number, label: string) =>
    string(row, column).toLowerCase() === label.toLowerCase();
  const isEmpty = (row: number) => COLUMNS.every((_, i) => string(row, i + 1) === "");
  const expectLabel = (row: number, column: number, expected: string) => {
    if (!isLabel(row, column, expected)) {
      issues.push({ cell: name(row, column), problem: "label_expected", expected });
    }
  };

  HEADER_LABELS.forEach((label, i) => {
    expectLabel(i + 1, 1, label);
  });
  COLUMNS.forEach((label, i) => {
    expectLabel(TABLE_HEADER_ROW, i + 1, label);
  });

  // The sections follow each other, so each is looked for below the one before.
  const rows: number[] = [];
  let from = TABLE_HEADER_ROW + 1;
  for (const section of SECTIONS) {
    let at = from;
    while (at <= cells.length && !isLabel(at, 1, section)) at++;
    if (at > cells.length) issues.push({ problem: "section_missing", expected: section });
    else from = at + 1;
    rows.push(at);
  }
  // Without the sections, anything said about the rows between them would be a guess.
  if (issues.some((issue) => issue.problem === "section_missing")) return { ok: false, issues };

  const [total, trialBalance, unreconciled, legend, conclusion] = rows as [
    number,
    number,
    number,
    number,
    number,
  ];
  const between = (start: number, end: number) =>
    Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i).filter(
      (row) => !isEmpty(row),
    );
  const amounts = (row: number) => ({
    per_client: number(row, 3),
    per_audit: number(row, 4),
    difference: number(row, 5),
    tick: string(row, 6),
  });
  const signed = (row: number) => ({ initials: string(row, 2), date: string(row, 3) });

  const lineRows = between(TABLE_HEADER_ROW + 1, total);
  if (lineRows.length === 0) {
    issues.push({ cell: name(TABLE_HEADER_ROW + 1, 1), problem: "no_lines" });
  }
  const conclusionRows = between(conclusion + 1, cells.length + 1);
  const workpaper: WorkpaperContent = {
    header: {
      client: string(1, 2),
      period_end: string(2, 2),
      reference: string(3, 2),
      title: string(4, 2),
      objective: string(5, 2),
    },
    signoff: { preparer: signed(6), reviewer: signed(7) },
    lines: lineRows.map((row) => ({
      row,
      description: string(row, 1),
      source: string(row, 2),
      ...amounts(row),
    })),
    totals: { row: total, ...amounts(total) },
    trial_balance: {
      row: trialBalance,
      reference: string(trialBalance, 2),
      amount: number(trialBalance, 4),
      tick: string(trialBalance, 6),
    },
    unreconciled: { row: unreconciled, amount: number(unreconciled, 4) },
    legend: between(legend + 1, conclusion).map((row) => ({
      row,
      symbol: string(row, 1),
      meaning: string(row, 2),
    })),
    conclusion: {
      row: conclusionRows[0] ?? conclusion + 1,
      text: conclusionRows.map((row) => string(row, 1)).join("\n"),
    },
  };
  if (issues.length > 0) return { ok: false, issues };
  if (!WorkpaperContentSchema.safeParse(workpaper).success) {
    return { ok: false, issues: [{ problem: "text_too_long" }] };
  }
  return { ok: true, workpaper };
}
