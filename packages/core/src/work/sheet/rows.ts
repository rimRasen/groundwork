/** The rows of the table, read by column wherever the columns stand. */
import type { Found, Row, SheetParts } from "./answer.js";
import type { Desk } from "./desk.js";
import type { Place } from "./grid.js";
import type { Labels } from "./labels.js";
import type { Table } from "./table.js";
import { asLabel, SHEET_COLUMNS, type SheetColumn, type SheetWords } from "./words.js";

type Sheet = { desk: Desk; labels: Labels; table: Table };
const AMOUNTS = ["per_client", "per_audit", "difference"] as const;
type Amount = (typeof AMOUNTS)[number];
const isAmount = (name: string): name is Amount => AMOUNTS.some((amount) => amount === name);

/** Asks once for all cells with words where a number should be. */
export function askForNumbers({ desk, labels, table }: Sheet, lines: number[]): void {
  const { total, columns } = table;
  const description = columns.get("description");
  if (total === undefined || description === undefined) return;
  // Of the rows below the total, those with a label of the table are read by column too.
  const rows = [...lines, total];
  for (let row = total + 1; row <= desk.grid.rows; row++) {
    const name = labels.isLabel({ row, column: description })
      ? desk.labelAt({ row, column: description })
      : undefined;
    if (name === "trial_balance" || name === "unreconciled") rows.push(row);
  }
  const wrong = AMOUNTS.flatMap((name) => {
    const column = columns.get(name);
    if (!column) return [];
    const cells = rows
      .map((row) => ({ row, column }))
      .filter((place) => desk.grid.at(place) !== null && !isNumber(desk, place));
    return cells.length > 0 ? [{ name, cells }] : [];
  });
  if (wrong.length === 0) return;
  const inBalance = wrong.some(({ cells }) => cells.some(({ row }) => row > total));
  const candidates = wrong.flatMap(({ cells }) => cells.map(desk.show));
  const about = [
    ...wrong.map(({ name }) => name),
    ...(inBalance ? ["trial_balance", "unreconciled"] : []),
  ];
  desk.ask({ about, why: "not_a_number", candidates });
}

/**
 * A header over two merged cells, with the values under the second one: the first column would
 * seem to be blank. So a filled cell without a header, beside a blank one with a header, asks.
 */
export function askForShifted({ desk, table }: Sheet, lines: number[]): void {
  const { header, columns } = table;
  for (const [name, column] of columns) {
    if (desk.choices.cells(name, "column")) continue;
    for (const beside of [column - 1, column + 1]) {
      if (desk.grid.at({ row: header, column: beside }) !== null) continue;
      const shifted = lines
        .filter((row) => desk.grid.at({ row, column }) === null)
        .map((row) => ({ row, column: beside }))
        .filter((place) => desk.grid.at(place) !== null);
      if (shifted.length === 0) continue;
      desk.ask({ about: [name], why: "unclear_value", candidates: shifted.map(desk.show) });
    }
  }
}

const isNumber = (desk: Desk, place: Place) => typeof desk.grid.at(place) === "number";

function readRow({ desk, table }: Sheet, row: number, wanted?: string[]): Row {
  const read: Row = { row, others: {} };
  for (const [name, column] of table.columns) {
    const place = { row, column };
    const isWrong = isAmount(name) && desk.grid.at(place) !== null && !isNumber(desk, place);
    if (isWrong || (wanted && !wanted.includes(name))) continue;
    const found = desk.show(place);
    if (isColumn(name)) Object.assign(read, { [name]: found });
    else read.others[name] = found;
  }
  return read;
}
const isColumn = (name: string): name is SheetColumn => SHEET_COLUMNS.some((one) => one === name);

/** The rows between the header and the total that have something in a column we know. */
export function lineRows(sheet: Sheet, words: SheetWords): number[] {
  const { desk, labels, table } = sheet;
  const { header, total, columns } = table;
  const description = columns.get("description");
  if (total === undefined || description === undefined) return [];
  const known = [...columns.values()];
  const lines = desk.choices.cells("lines", "lines");
  const isLine = (row: number) => lines?.some((place) => place?.row === row);
  const sums = lines ? sumRows(sheet, words).filter((row) => !isLine(row)) : [];
  const rows: number[] = [];
  for (let row = header + 1; row < total; row++) {
    const isFilled = known.some((column) => desk.grid.at({ row, column }) !== null);
    const isOther = labels.isLabel({ row, column: description }) || sums.includes(row);
    if (isFilled && !isOther) rows.push(row);
  }
  return rows;
}

/**
 * "Subtotal" or "Total hotels" among the lines, or "Grand total" below the total: a sum taken
 * for a line would be counted twice, and "Total Energy Ltd" is a line.
 */
export function askForSums(sheet: Sheet, words: SheetWords): void {
  const { desk, table } = sheet;
  const column = table.columns.get("description");
  if (column === undefined || desk.choices.cells("lines", "lines")) return;
  const doubtful = sumRows(sheet, words);
  if (doubtful.length === 0) return;
  const candidates = doubtful.map((row) => desk.show({ row, column }));
  desk.ask({ about: ["lines", "totals"], why: "line_or_sum", candidates });
}

function sumRows({ desk, labels, table }: Sheet, words: SheetWords): number[] {
  const { header, total, columns } = table;
  const column = columns.get("description");
  if (total === undefined || column === undefined) return [];
  const sums = (words.parts.totals ?? []).map((word) => {
    const escaped = asLabel(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`${escaped}(?![\\p{L}\\p{N}])`, "u");
  });
  const doubtful: number[] = [];
  for (let row = header + 1; row <= desk.grid.rows; row++) {
    const place = { row, column };
    if (row === total) continue;
    if (row > total && desk.grid.filled(row).length === 0) break;
    const value = desk.grid.at(place);
    if (typeof value !== "string" || labels.isLabel(place)) continue;
    if (sums.some((sum) => sum.test(asLabel(value)))) doubtful.push(row);
  }
  return doubtful;
}

export function readLines(sheet: Sheet, rows: number[]): Row[] {
  return rows.map((row) => readRow(sheet, row));
}

export function readTotals(sheet: Sheet): SheetParts["totals"] {
  const { total, columns } = sheet.table;
  const description = columns.get("description");
  if (total === undefined || description === undefined) return null;
  const label = sheet.desk.show({ row: total, column: description }).cell;
  const { others: _, ...read } = readRow(sheet, total, [...AMOUNTS, "tick"]);
  return { label, ...read };
}

export function readTrialBalance(sheet: Sheet): SheetParts["trial_balance"] {
  const { desk, table } = sheet;
  const label = rowOf(sheet, "trial_balance");
  if (!label) return null;
  const amount = onlyAmount(sheet, "trial_balance", label.row, ["per_client", "per_audit"]);
  if (amount === undefined) return null;
  const cellIn = (name: SheetColumn) => {
    const column = table.columns.get(name);
    return column ? desk.show({ row: label.row, column }) : undefined;
  };
  const [reference, tick] = [cellIn("source"), cellIn("tick")];
  return {
    ...{ label: desk.show(label).cell, row: label.row, amount },
    ...(reference ? { reference } : {}),
    ...(tick ? { tick } : {}),
  };
}

export function readUnreconciled(sheet: Sheet): SheetParts["unreconciled"] {
  const label = rowOf(sheet, "unreconciled");
  if (!label) return null;
  const amount = onlyAmount(sheet, "unreconciled", label.row, AMOUNTS);
  if (amount === undefined) return null;
  return { label: sheet.desk.show(label).cell, row: label.row, amount };
}

/** The label of a part that is a row, or the cell that a person said its amount is in. */
function rowOf({ desk, labels }: Sheet, name: string): Place | undefined {
  const chosen = desk.choices.cells(name, "value");
  if (!chosen) return labels.find(name);
  const [place] = chosen;
  const label = labels.word(name);
  return place && label ? { row: place.row, column: label.column } : label;
}

/** Firms put it in different columns, so the one number of the row counts. Two: a question. */
function onlyAmount(
  { desk, table }: Sheet,
  name: string,
  row: number,
  from: readonly Amount[],
): Found<number> | null | undefined {
  const chosen = desk.choices.cells(name, "value");
  if (chosen) {
    const [place] = chosen;
    return place && isNumber(desk, place) ? (desk.show(place) as Found<number>) : null;
  }
  const places = from.flatMap((amount) => {
    const column = table.columns.get(amount);
    return column && isNumber(desk, { row, column }) ? [{ row, column }] : [];
  });
  const [place, ...more] = places;
  if (!place) return null;
  if (more.length > 0) {
    desk.ask({ about: [name], why: "unclear_value", candidates: places.map(desk.show) });
    return undefined;
  }
  return desk.show(place) as Found<number>;
}
