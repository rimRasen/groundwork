/** The cells of one sheet, by row and column from 1, as in A1. */

/** A cell's value. A real date of Excel is its day, such as { date: "2027-01-28" }. */
export type SheetCell = string | number | null | { date: string };
export type Place = { row: number; column: number };

export function columnName(column: number): string {
  let name = "";
  for (let left = column; left > 0; left = Math.floor((left - 1) / 26)) {
    name = String.fromCharCode(65 + ((left - 1) % 26)) + name;
  }
  return name;
}
export const cellName = ({ row, column }: Place) => `${columnName(column)}${row}`;

/** The way back from "B12". */
export function placeOf(cell: string): Place {
  const letters = cell.replace(/\d+$/, "");
  const column = [...letters].reduce((all, one) => all * 26 + one.charCodeAt(0) - 64, 0);
  return { row: Number(cell.slice(letters.length)), column };
}

export type Grid = {
  rows: number;
  /** The columns that hold something in this row, from left to right. */
  filled: (row: number) => number[];
  /** Null when the cell is empty or only holds spaces. */
  at: (place: Place) => Exclude<SheetCell, null> | null;
};

export function gridOf(cells: SheetCell[][]): Grid {
  const values = Array.from(cells, (row) => new Map(filledCells(row ?? [])));
  const filled = values.map((row) => [...row.keys()]);
  return {
    rows: cells.length,
    filled: (row) => filled[row - 1] ?? [],
    at: ({ row, column }) => values[row - 1]?.get(column) ?? null,
  };
}

function filledCells(row: SheetCell[]): [number, Exclude<SheetCell, null>][] {
  return row.flatMap((cell, i) => {
    const value = typeof cell === "string" ? cell.trim() : cell;
    return value === null || value === undefined || value === "" ? [] : [[i + 1, value]];
  });
}
