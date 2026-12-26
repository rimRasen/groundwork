/**
 * The second firm's workpapers (M17.1): one readable spec per sheet, written as an .xlsx in that
 * firm's own layout and, for the same work, in the first firm's. Beside each file stands what a
 * correct reader finds in it: every part with its cell and value. Test material for M17.2, not
 * part of data/labelled/.
 * Run after changing a spec: `pnpm --filter @groundwork/api build:second-firm`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { Document, isMap, parse, visit } from "yaml";
import { z } from "zod";
import { buildWorkbook } from "./build-workpapers.js";

export const secondFirmDir = fileURLToPath(new URL("../../../data/second-firm", import.meta.url));
const sheetsDir = join(secondFirmDir, "workpapers");
const SHEET = "Testwork";
const FIXED_DATE = new Date("2027-01-12T00:00:00Z"); // stable file metadata

const COLUMN_PARTS = [
  ...(["tick", "description", "source", "per_audit", "per_client", "difference"] as const),
  "follow_up",
] as const;
type ColumnPart = (typeof COLUMN_PARTS)[number];
const Column = z.enum(COLUMN_PARTS);

const Words = z.strictObject({
  parts: z.strictObject({
    ...{ client: z.string(), title: z.string(), reference: z.string(), period_end: z.string() },
    ...{ conclusion: z.string(), objective: z.string(), total: z.string() },
    ...{ trial_balance: z.string(), preparer: z.string(), reviewer: z.string() },
  }),
  columns: z.record(Column.exclude(["follow_up"]), z.string()),
  difference_is: z.literal("per_audit - per_client"),
  dates: z.literal("month/day/year"),
  no_part_today: z.strictObject({
    ...{ work_done: z.string(), population: z.string(), sample_size: z.string() },
    ...{ performance_materiality: z.string(), posting_threshold: z.string() },
    ...{ follow_up: z.string(), partner_review: z.string() },
  }),
  marks: z.record(z.string(), z.string()),
  exception_marks: z.array(z.string()),
  always_there: z.array(z.string()),
});
export const words = Words.parse(parse(readFileSync(join(secondFirmDir, "words.yaml"), "utf8")));

/** An ISO date, or empty when nobody signed. */
const Day = z.union([z.iso.date(), z.literal("")]);
const SignOff = z.strictObject({ initials: z.string(), date: Day });
const Amounts = { per_audit: z.number(), per_client: z.number(), difference: z.number() };
/** Dates are ISO here; each layout writes them its own way. `difference` is the firm's own. */
const SheetSpec = z.strictObject({
  ...{ client: z.string(), title: z.string(), reference: z.string(), period_end: Day },
  ...{ conclusion: z.string(), objective: z.string(), work_done: z.string() },
  ...{ population: z.string(), sample_size: z.number().nullable() },
  ...{ performance_materiality: z.number().nullable(), posting_threshold: z.number().nullable() },
  lines: z
    .array(
      z.strictObject({
        ...{ tick: z.string(), description: z.string(), source: z.string(), ...Amounts },
        follow_up: z.string().default(""),
      }),
    )
    .min(1),
  totals: z.strictObject({ tick: z.string(), ...Amounts }),
  trial_balance: z.strictObject({ tick: z.string(), reference: z.string(), amount: z.number() }),
  ...{ preparer: SignOff, reviewer: SignOff, partner_review: SignOff },
});
type SheetSpec = z.infer<typeof SheetSpec>;

const Finding = z.strictObject({
  /** Null when the firm asks for something that no rule can say today (`asks`). */
  rule: z.string().nullable(),
  asks: z.string().optional(),
  /** Paths into the parts, such as lines.2.source. Lines count from 1. */
  at: z.array(z.string()).min(1),
  /** What the checks of today make of the version in the first firm's layout. */
  today: z.enum(["found", "missed", "needs_model", "no_rule"]),
});
export type ExpectedFinding = z.infer<typeof Finding>;

const Change = z.strictObject({
  rows_above_table: z.array(z.array(z.union([z.string(), z.number()]))).optional(),
  swap_columns: z.tuple([Column, Column]).optional(),
  leave_out: z.literal("objective").optional(),
  headers: z.partialRecord(Column, z.string()).optional(),
});
const Id = z.string().regex(/^TQ\d{2}$/);
const Spec = z.union([
  z.strictObject({
    ...{ id: Id, note: z.string(), real_dates: z.boolean().default(false) },
    ...{ sheet: SheetSpec, findings: z.array(Finding) },
  }),
  z.strictObject({
    ...{ id: Id, note: z.string(), base: Id, change: Change, correct_reader: z.string() },
    ask: z.array(z.strictObject({ about: z.array(Column), why: z.string() })).default([]),
  }),
]);
type Spec = z.infer<typeof Spec>;
type BaseSpec = Extract<Spec, { sheet: unknown }>;

export type Found = { label?: string; cell: string; value: string | number | null; means?: string };
type SignOffFound = { label: string; initials: Found; date: Found };
type LineFound = { row: number } & Partial<Record<ColumnPart, Found>>;
/** What a correct reader finds in one file. */
export type Parts = {
  sheet: string;
  parts: Record<string, unknown> & {
    preparer: SignOffFound;
    reviewer: SignOffFound;
    table: { header_row: number; columns: Partial<Record<ColumnPart, string>> };
    lines: LineFound[];
  };
  /** Parts Groundwork has and this sheet doesn't. */
  not_found: string[];
};
export type SecondFirmWorkpaper = {
  id: string;
  note: string;
  base?: string;
  findings: ExpectedFinding[];
  own: { file: string; workbook: ExcelJS.Workbook; expected: Record<string, unknown> & Parts };
  /** Only for the sheets that aren't a variation of another. */
  first?: { file: string; workbook: ExcelJS.Workbook; expected: Record<string, unknown> & Parts };
};

const letter = (column: number) => String.fromCharCode(64 + column);
const AMOUNT = "#,##0;(#,##0);0";

/** 2027-01-08 as 01/08/2027 or 08.01.2027. */
const monthFirst = (day: string) => day.replace(/^(\d+)-(\d+)-(\d+)$/, "$2/$3/$1");
const dayFirst = (day: string) => day.replace(/^(\d+)-(\d+)-(\d+)$/, "$3.$2.$1");
const dated = (cell: string, day: string, show: (day: string) => string): Found => ({
  ...{ cell, value: show(day) },
  ...(day ? { means: day } : {}),
});

/** The second firm's sheet: result at the top, marks first, sign-off at the bottom. */
function ownLayout(spec: BaseSpec, change: z.infer<typeof Change> = {}) {
  const { sheet } = spec;
  const { parts: label, no_part_today: more } = words;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Tessmer Quayle PLLC (fictional)";
  workbook.created = FIXED_DATE;
  workbook.modified = FIXED_DATE;
  const ws = workbook.addWorksheet(SHEET);
  ws.columns = [24, 34, 28, 14, 14, 20, 30].map((width) => ({ width }));

  const put = (row: number, column: number, value: string | number | null): string => {
    const cell = ws.getCell(row, column);
    if (value !== null && value !== "") cell.value = value;
    if (typeof value === "number") cell.numFmt = AMOUNT;
    return cell.address;
  };
  const day = (row: number, column: number, value: string): Found => {
    const cell = put(row, column, monthFirst(value));
    if (spec.real_dates && value) {
      ws.getCell(cell).value = new Date(`${value}T00:00:00Z`);
      ws.getCell(cell).numFmt = "mm/dd/yyyy";
    }
    return dated(cell, value, monthFirst);
  };
  const field = (row: number, column: number, name: string, value: string | number | null) => ({
    label: put(row, column, name),
    cell: put(row, column + 1, value),
    value,
  });

  ws.getCell("A1").value = "Tessmer Quayle PLLC · Testwork";
  const client = field(2, 1, label.client, sheet.client);
  const reference = field(2, 6, label.reference, sheet.reference);
  const title = field(3, 1, label.title, sheet.title);
  const period_end = { label: put(3, 6, label.period_end), ...day(3, 7, sheet.period_end) };
  let row = 5;
  const conclusion = field(row++, 1, label.conclusion, sheet.conclusion);
  const objective =
    change.leave_out === "objective"
      ? undefined
      : field(row++, 1, label.objective, sheet.objective);
  const work_done = field(row++, 1, more.work_done, sheet.work_done);
  const population = field(row, 1, more.population, sheet.population);
  const sample_size = field(row++, 6, more.sample_size, sheet.sample_size);
  const performance_materiality = field(
    ...([row, 1, more.performance_materiality, sheet.performance_materiality] as const),
  );
  const posting_threshold = field(row++, 6, more.posting_threshold, sheet.posting_threshold);
  row++;
  for (const values of change.rows_above_table ?? []) {
    values.forEach((value, i) => {
      put(row, i + 1, value);
    });
    row++;
  }

  const order = [...COLUMN_PARTS];
  if (change.swap_columns) {
    const [a, b] = change.swap_columns.map((part) => order.indexOf(part)) as [number, number];
    [order[a], order[b]] = [order[b] as ColumnPart, order[a] as ColumnPart];
  }
  const at = (part: ColumnPart) => order.indexOf(part) + 1;
  const headers = { ...words.columns, follow_up: more.follow_up, ...change.headers };
  const header_row = row++;
  for (const part of order) put(header_row, at(part), headers[part] ?? "");
  ws.getRow(header_row).font = { bold: true };

  const cellsOf = (values: Partial<Record<ColumnPart, string | number>>): LineFound => {
    const found = Object.entries(values).map(([part, value]) => {
      return [part, { cell: put(row, at(part as ColumnPart), value), value }];
    });
    return { row: row++, ...Object.fromEntries(found) };
  };
  const lines = sheet.lines.map(cellsOf);
  const totalLabel = put(row, at("description"), label.total);
  const totals = { label: totalLabel, ...cellsOf(sheet.totals) };
  const { tick, reference: source, amount } = sheet.trial_balance;
  const balanceLabel = put(row, at("description"), label.trial_balance);
  const { per_client, source: ref, ...balance } = cellsOf({ tick, source, per_client: amount });
  const trial_balance = { label: balanceLabel, ...balance, reference: ref, amount: per_client };

  row++;
  ["Signed off", "Initials", "Date"].forEach((text, i) => {
    put(row, i + 1, text);
  });
  row++;
  const signed = (name: string, { initials, date }: SheetSpec["preparer"]): SignOffFound => {
    const at = row++;
    return {
      label: put(at, 1, name),
      initials: { cell: put(at, 2, initials), value: initials },
      date: day(at, 3, date),
    };
  };
  const preparer = signed(label.preparer, sheet.preparer);
  const reviewer = signed(label.reviewer, sheet.reviewer);
  const partner_review = signed(more.partner_review, sheet.partner_review);

  const unsure = change.headers ? Object.keys(change.headers) : [];
  const columns = Object.fromEntries(
    order.filter((part) => !unsure.includes(part)).map((part) => [part, letter(at(part))]),
  );
  // What stands in a column that nobody can name isn't found either.
  const sure = <T extends object>(row: T): T =>
    Object.fromEntries(Object.entries(row).filter(([part]) => !unsure.includes(part))) as T;
  const { amount: balanceAmount, ...restOfBalance } = trial_balance;
  const parts = {
    ...{ client, title, reference, period_end, conclusion },
    ...(objective ? { objective } : {}),
    table: { header_row, columns },
    ...{ lines: lines.map(sure), totals: sure(totals), preparer, reviewer },
    trial_balance: unsure.includes("per_client")
      ? restOfBalance
      : { ...restOfBalance, amount: balanceAmount },
    no_part_today: {
      ...{ work_done, population, sample_size, performance_materiality, posting_threshold },
      partner_review,
    },
  };
  const not_found = ["legend", "unreconciled", ...(objective ? [] : ["objective"])];
  return { workbook, parts, not_found, columnOf: (part: ColumnPart) => letter(at(part)) };
}

/** The same work in the first firm's layout. Texts and amounts stay; only the form changes. */
function firstLayout({ sheet }: BaseSpec) {
  const marks = [...sheet.lines, sheet.totals, sheet.trial_balance].flatMap(({ tick }) =>
    tick.split(" "),
  );
  const legend = Object.entries(words.marks)
    .filter(([symbol]) => marks.includes(symbol))
    .map(([symbol, meaning]) => ({ symbol, meaning }));
  // Per client minus per audit. `|| 0`: minus zero is zero.
  const turned = <T extends { difference: number }>(row: T) => ({
    ...row,
    difference: -row.difference || 0,
  });
  const { client, title, reference, objective, conclusion, trial_balance, preparer, reviewer } =
    sheet;
  const lines = sheet.lines.map(({ follow_up: _, ...line }) => turned(line));
  const totals = turned(sheet.totals);
  const workbook = buildWorkbook({
    header: { client, period_end: dayFirst(sheet.period_end), reference, title, objective },
    signoff: {
      preparer: { ...preparer, date: dayFirst(preparer.date) },
      reviewer: { ...reviewer, date: dayFirst(reviewer.date) },
    },
    ...{ lines, totals, trial_balance, legend, conclusion },
    // The second firm has no such row. Zero says that no difference is shown.
    unreconciled: 0,
  });
  workbook.creator = "Tessmer Quayle PLLC (fictional)";

  const field = (row: number, value: string): Found => ({
    ...{ label: `A${row}`, cell: `B${row}`, value },
  });
  const signed = (row: number, { initials, date }: SheetSpec["preparer"]): SignOffFound => ({
    label: `A${row}`,
    initials: { cell: `B${row}`, value: initials },
    date: dated(`C${row}`, date, dayFirst),
  });
  const columns = {
    ...{ description: "A", source: "B", per_client: "C", per_audit: "D", difference: "E" },
    tick: "F",
  };
  const cellsOf = (row: number, values: Record<string, string | number>): LineFound => ({
    row,
    ...Object.fromEntries(
      Object.entries(values).map(([part, value]) => [
        part,
        { cell: `${columns[part as keyof typeof columns]}${row}`, value },
      ]),
    ),
  });
  const total = 10 + lines.length;
  const legendAt = total + 4;
  const conclusionAt = legendAt + legend.length + 2;
  const { tick, reference: source, amount } = trial_balance;
  const balance = cellsOf(total + 1, { tick, source, per_audit: amount });
  const parts = {
    client: field(1, client),
    period_end: { ...field(2, ""), ...dated("B2", sheet.period_end, dayFirst) },
    reference: field(3, reference),
    title: field(4, title),
    objective: field(5, objective),
    preparer: signed(6, preparer),
    reviewer: signed(7, reviewer),
    table: { header_row: 9, columns },
    lines: lines.map((line, i) => cellsOf(10 + i, line)),
    totals: { label: `A${total}`, ...cellsOf(total, totals) },
    trial_balance: {
      ...{ label: `A${total + 1}`, row: total + 1, tick: balance.tick },
      ...{ reference: balance.source, amount: balance.per_audit },
    },
    unreconciled: { label: `A${total + 2}`, cell: `D${total + 2}`, value: 0 },
    legend: legend.map(({ symbol, meaning }, i) => {
      const row = legendAt + 1 + i;
      const of = (cell: string, value: string) => ({ cell, value });
      return { row, symbol: of(`A${row}`, symbol), meaning: of(`B${row}`, meaning) };
    }),
    conclusion: { label: `A${conclusionAt}`, cell: `A${conclusionAt + 1}`, value: conclusion },
  };
  return { workbook, parts, not_found: [] };
}

function readSpecs(): Spec[] {
  return readdirSync(sheetsDir)
    .filter((name) => name.endsWith(".spec.yaml"))
    .sort()
    .map((name) => {
      const spec = Spec.safeParse(parse(readFileSync(join(sheetsDir, name), "utf8")));
      if (!spec.success) throw new Error(`${name}: ${spec.error.message}`);
      if (`${spec.data.id}.spec.yaml` !== name) throw new Error(`${name}: wrong id`);
      return spec.data;
    });
}

/** The cell of a path such as lines.2.source. */
export function cellAt(parts: Record<string, unknown>, path: string): string {
  let here: unknown = parts;
  for (const key of path.split(".")) {
    here = (here as Record<string, unknown>)?.[Array.isArray(here) ? Number(key) - 1 : key];
  }
  const cell = (here as Found | undefined)?.cell;
  if (!cell) throw new Error(`no cell at ${path}`);
  return cell;
}

export function buildSecondFirm(): SecondFirmWorkpaper[] {
  const specs = readSpecs();
  return specs.map((spec) => {
    const base = "base" in spec ? specs.find(({ id }) => id === spec.base) : spec;
    if (!base || !("sheet" in base)) throw new Error(`${spec.id}: no such base`);
    const { id, note } = spec;
    const own = ownLayout(base, "base" in spec ? spec.change : {});
    const { columnOf, workbook, parts, not_found } = own;
    const file = `${id}.xlsx`;
    if ("base" in spec) {
      const ask = spec.ask.map(({ about, why }) => ({
        ...{ about, why, columns: about.map(columnOf).sort() },
        right_answer: Object.fromEntries(about.map((part) => [part, columnOf(part)])),
      }));
      const expected = {
        ...{
          file,
          sheet: SHEET,
          variation_of: spec.base,
          note,
          correct_reader: spec.correct_reader,
        },
        ...{ answer: ask.length > 0 ? "ask" : "read", ask, parts, not_found },
        findings: [],
      };
      return { id, note, base: spec.base, findings: [], own: { file, workbook, expected } };
    }
    const { findings } = spec;
    /** What is in no part of the first layout has no cell there. */
    const placed = (within: Record<string, unknown>, isOwn: boolean) =>
      findings
        .filter(({ rule }) => isOwn || rule !== null)
        .map(({ at, ...finding }) => ({
          ...finding,
          cells: at.map((path) => cellAt(within, path)),
        }));
    const first = firstLayout(spec);
    const firstFile = `${id}-first-layout.xlsx`;
    return {
      ...{ id, note, findings },
      own: {
        ...{ file, workbook },
        expected: {
          ...{ file, sheet: SHEET, note, answer: "read", ask: [], parts, not_found },
          findings: placed(parts, true),
        },
      },
      first: {
        ...{ file: firstFile, workbook: first.workbook },
        expected: {
          ...{ file: firstFile, sheet: "WP", note: `${id} in the first firm's layout.` },
          ...{ answer: "read", ask: [], parts: first.parts, not_found: first.not_found },
          findings: placed(first.parts, false),
        },
      },
    };
  });
}

export const partsFile = (file: string) => join(sheetsDir, file.replace(/\.xlsx$/, ".parts.yaml"));
export const sheetFile = (file: string) => join(sheetsDir, file);

function toYaml(expected: Record<string, unknown>): string {
  const document = new Document(expected, { aliasDuplicateObjects: false });
  document.commentBefore =
    " Written by scripts/second-firm-workpapers.ts from the spec. Don't edit.";
  visit(document, {
    // One line for each part.
    Map(_, node) {
      if (node.items.every(({ value }) => !isMap(value))) node.flow = node.has("cell");
    },
  });
  return document.toString({ lineWidth: 0 });
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/second-firm-workpapers.ts")) {
  const built = buildSecondFirm().flatMap(({ own, first }) => (first ? [own, first] : [own]));
  for (const { file, workbook, expected } of built) {
    await workbook.xlsx.writeFile(sheetFile(file));
    writeFileSync(partsFile(file), toYaml(expected));
  }
  console.log(`Wrote ${built.length} workpapers to data/second-firm/workpapers/`);
}
