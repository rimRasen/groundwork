/** A finished reading as it is stored (M17.5, docs/design/sheets.md). */
import type { SheetLayout } from "./layout.js";
import { OUR_COLUMNS, wordFor } from "./places.js";
import type { Field, Found, SheetParts, SignOff } from "./sheet/answer.js";
import { asText } from "./sheet/desk.js";
import { placeOf, type SheetCell } from "./sheet/grid.js";
import type { SheetReading } from "./sheet/read-sheet.js";
import { OUR_SETTINGS } from "./sheet/settings.js";
import {
  asLabel,
  SHEET_COLUMNS,
  SHEET_FIELDS,
  SHEET_SIGNOFFS,
  type SheetPart,
} from "./sheet/words.js";
import { type WorkpaperContent, WorkpaperContentSchema } from "./workpaper.js";

/** More cells than this aren't listed, only counted. */
const MOST_UNUSED = 200;

const text = (found?: Found | null) => String(found?.value ?? "");
const amount = (found?: Found | null) => (typeof found?.value === "number" ? found.value : null);
const cellsOf = ({ cell, more_cells = [] }: Found) => [cell, ...more_cells];

/** Undefined when a text is too long to be stored. */
export function storedSheet(
  cells: SheetCell[][],
  { answer, used, settings }: SheetReading,
  sheet: string,
): WorkpaperContent | undefined {
  if (answer.answer !== "read") throw new Error("only a finished reading can be stored");
  const { workpaper: parts, unused } = answer;
  const wordAt = (cell: string) => {
    const { row, column } = placeOf(cell);
    return asText(cells[row - 1]?.[column - 1] ?? null).trim();
  };
  const layout: SheetLayout = {
    sheet,
    header_row: parts.table?.header_row ?? 1,
    columns: Object.fromEntries(
      Object.entries(parts.table?.columns ?? {}).map(([name, letter]) => [
        ...[name, { letter, word: wordAt(`${letter}${parts.table?.header_row}`) }],
      ]),
    ),
    parts: partsIn(parts, wordAt),
    own: ownIn(parts, wordAt),
    days: daysIn(parts),
    ...(settings.difference_is ? { difference_is: settings.difference_is } : {}),
    ...(settings.dates ? { dates: settings.dates } : {}),
    unused: {
      cells: unused.slice(0, MOST_UNUSED),
      more: Math.max(0, unused.length - MOST_UNUSED),
    },
    answers: used,
  };
  const content = contentOf(parts);
  const stored = isOurTemplate(layout, content) ? content : { ...content, layout };
  const result = WorkpaperContentSchema.safeParse(stored);
  return result.success ? result.data : undefined;
}

function contentOf(parts: SheetParts): WorkpaperContent {
  const { totals, trial_balance, unreconciled, legend, conclusion } = parts;
  const signed = (part: SignOff | null) => ({
    ...{ initials: text(part?.initials), date: text(part?.date) },
  });
  const amounts = (
    row: Partial<Record<"per_client" | "per_audit" | "difference" | "tick", Found>>,
  ) => ({
    ...{ per_client: amount(row.per_client), per_audit: amount(row.per_audit) },
    ...{ difference: amount(row.difference), tick: text(row.tick) },
  });
  return {
    header: {
      ...{ client: text(parts.client), period_end: text(parts.period_end) },
      ...{ reference: text(parts.reference), title: text(parts.title) },
      objective: text(parts.objective),
    },
    signoff: { preparer: signed(parts.preparer), reviewer: signed(parts.reviewer) },
    lines: parts.lines.map((line) => ({
      ...{ row: line.row, description: text(line.description), source: text(line.source) },
      ...amounts(line),
    })),
    totals: { row: totals?.row ?? 0, ...amounts(totals ?? {}) },
    trial_balance: {
      ...{ row: trial_balance?.row ?? 0, reference: text(trial_balance?.reference) },
      ...{ amount: amount(trial_balance?.amount), tick: text(trial_balance?.tick) },
    },
    unreconciled: { row: unreconciled?.row ?? 0, amount: amount(unreconciled?.amount) },
    legend: (legend?.rows ?? []).map(({ row, symbol, meaning }) => ({
      ...{ row, symbol: text(symbol), meaning: text(meaning) },
    })),
    conclusion: { row: conclusion ? placeOf(conclusion.cell).row : 0, text: text(conclusion) },
  };
}

function partsIn(parts: SheetParts, wordAt: (cell: string) => string): SheetLayout["parts"] {
  const { totals, trial_balance, unreconciled, legend } = parts;
  const found: SheetLayout["parts"] = {};
  const add = (name: SheetPart, part: { label: string } | null, cells: (string | null)[]) => {
    if (part) found[name] = { label: part.label, word: wordAt(part.label), cells };
  };
  for (const name of SHEET_FIELDS) {
    const part = parts[name];
    if (part) add(name, part, cellsOf(part));
  }
  for (const name of SHEET_SIGNOFFS) {
    const part = parts[name];
    if (part) add(name, part, [part.initials.cell, part.date.cell]);
  }
  add("totals", totals, []);
  add("trial_balance", trial_balance, [
    ...[trial_balance?.reference?.cell ?? null, trial_balance?.amount?.cell ?? null],
    trial_balance?.tick?.cell ?? null,
  ]);
  add("unreconciled", unreconciled, [unreconciled?.amount?.cell ?? null]);
  const marks = (legend?.rows ?? []).flatMap(({ symbol, meaning }) => [symbol.cell, meaning.cell]);
  add("legend", legend, marks);
  return found;
}

function ownIn(
  { others, other_signoffs, lines }: SheetParts,
  wordAt: (cell: string) => string,
): SheetLayout["own"] {
  const labelOf = ({ label }: { label: string }) => ({ label, word: wordAt(label) });
  const only = ({ cell, value }: Found) => ({ cell, value });
  const fields = Object.entries(others).map(([name, field]: [string, Field]) => [
    ...[name, { ...labelOf(field), cells: cellsOf(field), value: field.value }],
  ]);
  const signoffs = Object.entries(other_signoffs).map(([name, signed]) => [
    ...[name, { ...labelOf(signed), initials: only(signed.initials), date: only(signed.date) }],
  ]);
  return {
    ...{ fields: Object.fromEntries(fields), signoffs: Object.fromEntries(signoffs) },
    lines: lines.flatMap(({ row, others }) =>
      Object.entries(others).map(([column, { value }]) => ({ row, column, value })),
    ),
  };
}

function daysIn({ period_end, preparer, reviewer, other_signoffs }: SheetParts) {
  const signoffs = { preparer, reviewer, ...other_signoffs };
  const dates = Object.entries(signoffs).map(([name, part]) => [name, part?.date.means]);
  const known = [["period_end", period_end?.means], ...dates].filter(([, day]) => day);
  return Object.fromEntries(known) as SheetLayout["days"];
}

/** Whether nothing has to be said about where things are and what they mean. What is filled in
 * elsewhere on our template was never kept. */
function isOurTemplate(layout: SheetLayout, content: WorkpaperContent): boolean {
  const { difference_is, dates } = OUR_SETTINGS.words;
  return (
    (layout.difference_is ?? difference_is) === difference_is &&
    (layout.dates ?? dates) === dates &&
    layout.answers.length === 0 &&
    looksLikeOurs({ ...content, layout })
  );
}

/** Whether every label, cell and part is the one of our template, so that a page that only knows
 * our template draws the sheet rightly. */
export function looksLikeOurs({ layout, ...content }: WorkpaperContent): boolean {
  if (!layout) return true;
  const { parts, columns, own } = layout;
  const { totals, trial_balance, unreconciled } = content;
  const isOurWord = (name: SheetPart) => {
    const { word } = parts[name] ?? {};
    return word !== undefined && asLabel(word) === asLabel(wordFor(name));
  };
  const fields = ["client", "period_end", "reference", "title", "objective"] as const;
  const isAt = (name: SheetPart, row: number, cells: string[]) => {
    const part = parts[name];
    // A row that has no amount doesn't say in which column it would be.
    return (
      isOurWord(name) &&
      part?.label === `A${row}` &&
      part.cells.length === cells.length &&
      part.cells.every((cell, i) => cell === null || cell === cells[i])
    );
  };
  const inColumns = (name: SheetPart, letters: string) => {
    const { label = "", cells = [] } = parts[name] ?? {};
    return (
      isOurWord(name) &&
      label.startsWith("A") &&
      cells.every((cell, i) => {
        const letter = letters[i % letters.length];
        if (!cell) return false;
        return cell.replace(/\d+/, "") === letter && placeOf(cell).row > placeOf(label).row;
      })
    );
  };
  const rows = [
    ...[totals.row, trial_balance.row, unreconciled.row],
    ...[parts.legend?.label, parts.conclusion?.label].map((label) => placeOf(label ?? "A1").row),
  ];
  return (
    [own.fields, own.signoffs].every((group) => Object.keys(group).length === 0) &&
    layout.header_row === 9 &&
    Object.keys(columns).length === SHEET_COLUMNS.length &&
    SHEET_COLUMNS.every((name) => {
      const [here, ours] = [columns[name], OUR_COLUMNS[name]];
      return (
        here?.letter === ours?.letter && asLabel(here?.word ?? "") === asLabel(ours?.word ?? "")
      );
    }) &&
    fields.every((name, i) => isAt(name, i + 1, [`B${i + 1}`])) &&
    SHEET_SIGNOFFS.every((name, i) => isAt(name, i + 6, [`B${i + 6}`, `C${i + 6}`])) &&
    isAt("totals", totals.row, []) &&
    isAt(
      "trial_balance",
      trial_balance.row,
      ["B", "D", "F"].map((one) => one + trial_balance.row),
    ) &&
    isAt("unreconciled", unreconciled.row, [`D${unreconciled.row}`]) &&
    inColumns("legend", "AB") &&
    inColumns("conclusion", "A") &&
    rows.every((row, i) => i === 0 || row > (rows[i - 1] ?? 0))
  );
}
