/**
 * The cells of a workpaper in any layout, from where its parts were found (M17.6,
 * docs/design/sheets.md). Pure.
 */
import { columnName, placeOf, placesOf } from "@groundwork/core";
import type { WorkpaperContent } from "./work-items";

export type CellValue = string | number | null;
export type DrawnCell = {
  cell: string;
  value: CellValue;
  /** How many columns it takes: long text goes on over the empty cells beside it. */
  span: number;
  /** It belongs to a part of the workpaper, so people can point at it. */
  isPart: boolean;
  /** Filled in, and nobody could say what it is. */
  isLeftOver: boolean;
};
export type DrawnRow = { row: number; cells: DrawnCell[]; look?: "heading" | "total" };
export type OtherSheet = WorkpaperContent & { layout: NonNullable<WorkpaperContent["layout"]> };

const AMOUNT = /^(?:(?:lines|totals)\.(?:per_client|per_audit|difference)|\w+\.amount)$/;
/** Text that a firm writes over several columns. */
const LONG = /^(?:client|title|reference|period_end|objective|conclusion|own\.\w+)(?:\.\d+)?$/;
/** A left-over text that is longer than this is written over the cells beside it. */
const LONG_TEXT = 24;

export function rowsAsFound(sheet: OtherSheet): { columns: string[]; rows: DrawnRow[] } {
  const { layout, totals } = sheet;
  const cells = new Map<string, Omit<DrawnCell, "cell" | "span"> & { isLong: boolean }>();
  const typed = ownValues(sheet);
  for (const { cell, part, value } of placesOf(sheet).at.values()) {
    const amount = AMOUNT.test(part) && value !== "" ? Number(value) : value;
    cells.set(cell, {
      value: typed.get(cell) ?? amount,
      isLong: LONG.test(part) || part === "legend.meaning",
      ...{ isPart: true, isLeftOver: false },
    });
  }
  for (const { letter, word } of Object.values(layout.columns)) {
    cells.set(`${letter}${layout.header_row}`, {
      ...{ value: word, isLong: false, isPart: false, isLeftOver: false },
    });
  }
  const isInTable = (row: number) => row >= layout.header_row && row <= totals.row;
  for (const { cell, value } of layout.unused?.cells ?? []) {
    if (cells.has(cell)) continue;
    const isLong = String(value ?? "").length > LONG_TEXT && !isInTable(placeOf(cell).row);
    cells.set(cell, { value, isLong, isPart: false, isLeftOver: true });
  }

  const places = [...cells.keys()].map(placeOf);
  const width = Math.max(...places.map(({ column }) => column));
  const numbers = [...new Set(places.map(({ row }) => row))].sort((a, b) => a - b);
  const rows = numbers.map((row): DrawnRow => {
    const drawn: DrawnCell[] = [];
    for (let column = 1; column <= width; column++) {
      const cell = `${columnName(column)}${row}`;
      const { isLong, ...found } = cells.get(cell) ?? {
        ...{ value: null, isLong: false, isPart: false, isLeftOver: false },
      };
      let span = 1;
      while (isLong && column < width && !cells.has(`${columnName(column + 1)}${row}`)) {
        span++;
        column++;
      }
      drawn.push({ cell, span, ...found });
    }
    const look = row === layout.header_row ? "heading" : row === totals.row ? "total" : undefined;
    return { row, cells: drawn, ...(look && { look }) };
  });
  return { columns: Array.from({ length: width }, (_, i) => columnName(i + 1)), rows };
}

/** Where a cell says something else than the whole part: numbers of the firm's own parts, and
 * each row of a text over several rows. */
function ownValues({ header, conclusion, layout }: OtherSheet): Map<string, CellValue> {
  const values = new Map<string, CellValue>();
  const add = (cells: readonly (string | null)[], value: CellValue) => {
    const lines = cells.length > 1 ? String(value ?? "").split("\n") : [];
    cells.forEach((cell, i) => {
      if (!cell) return;
      // With line breaks inside a cell, nobody knows any more which row had which words.
      if (cells.length === 1) values.set(cell, value);
      else if (lines.length === cells.length) values.set(cell, lines[i] ?? "");
      else values.set(cell, i === 0 ? value : "");
    });
  };
  const texts = { ...header, conclusion: conclusion.text };
  for (const [name, value] of Object.entries(texts)) {
    add(layout.parts[name as keyof typeof texts]?.cells ?? [], value);
  }
  for (const { cells, value } of Object.values(layout.own.fields)) add(cells, value);
  for (const { row, column, value } of layout.own.lines) {
    const letter = layout.columns[column]?.letter;
    if (letter) values.set(`${letter}${row}`, value);
  }
  return values;
}
