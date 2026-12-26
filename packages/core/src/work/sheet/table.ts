/** The table of a sheet: its header, its columns by their words, and where its lines end. */
import { asText, type Desk } from "./desk.js";
import type { Place } from "./grid.js";
import { asLabel, SHEET_COLUMNS, type SheetWords } from "./words.js";

/** Rows with the words of at least two columns. One word alone could be any text. */
export function headerRows({ grid, columnOf }: Desk): number[] {
  const rows: number[] = [];
  for (let row = 1; row <= grid.rows; row++) {
    const names = grid.filled(row).map((column) => columnOf({ row, column }));
    if (new Set(names.filter((name) => name !== undefined)).size > 1) rows.push(row);
  }
  return rows;
}

export type Table = {
  header: number;
  /** The columns that can be named without doubt. */
  columns: Map<string, number>;
  /** The row of the total, if it is certain. */
  total: number | undefined;
  /** The last row that surely belongs to the table. */
  end: number;
};

export function readTable(desk: Desk, words: SheetWords, header: number): Table {
  const { grid, columnOf, ask, show } = desk;
  const named = new Map<string, number[]>();
  for (const column of grid.filled(header)) {
    const name = columnOf({ row: header, column });
    if (!name) continue;
    const places = named.get(name);
    // Not a new list each time: with thousands of columns, copying takes seconds.
    if (places) places.push(column);
    else named.set(name, [column]);
  }
  const columns = new Map<string, number>();
  for (const [name, places] of named) {
    if (places.length === 1) columns.set(name, places[0] as number);
    else {
      const candidates = places.map((column) => show({ row: header, column }));
      ask({ about: withLines([name]), why: "several_labels", candidates });
    }
  }

  const totals = placesOfTotal(desk, words, header);
  const [total] = totals;
  const description = columns.get("description");
  const isCertain = totals.length === 1 && total?.column === description;
  const body =
    totals.length === 1 && total ? rowsUpTo(desk, header, total.row) : openBody(desk, header);
  askForColumns(desk, header, body, named);

  if (description !== undefined && !isCertain) {
    const candidates =
      totals.length > 0 ? totals : body.map((row) => ({ row, column: description }));
    const why =
      totals.length === 0 ? "no_total" : totals.length > 1 ? "several_labels" : "unexpected_place";
    ask({ about: ["totals", "lines"], why, candidates: candidates.map(show) });
  }
  return {
    ...{ header, columns, total: isCertain ? total?.row : undefined },
    end: isCertain && total ? total.row : header,
  };
}

/** Lines and total are found by the column of the descriptions. */
const withLines = (columns: string[]) =>
  columns.includes("description") ? [...columns, "lines", "totals"] : columns;

function placesOfTotal({ grid }: Desk, words: SheetWords, header: number): Place[] {
  const wanted = new Set((words.parts.totals ?? []).map(asLabel));
  return rowsUpTo({ grid }, header, grid.rows).flatMap((row) =>
    grid
      .filled(row)
      .map((column) => ({ row, column }))
      .filter((place) => wanted.has(asLabel(asText(grid.at(place))))),
  );
}

/** The filled rows below the header, up to and with `last`. */
function rowsUpTo({ grid }: Pick<Desk, "grid">, header: number, last: number): number[] {
  const rows: number[] = [];
  for (let row = header + 1; row <= last; row++) if (grid.filled(row).length > 0) rows.push(row);
  return rows;
}

/** Without a total, the rows down to the next label could all be lines. */
function openBody(desk: Desk, header: number): number[] {
  const rows = rowsUpTo(desk, header, desk.grid.rows);
  const next = rows.findIndex((row) =>
    desk.grid.filled(row).some((column) => desk.labelAt({ row, column })),
  );
  return next < 0 ? rows : rows.slice(0, next);
}

/**
 * A column of ours is missing and one that nobody can name is there: it may be that one. What
 * its cells look like isn't evidence, because a mix-up is just what the checks should find.
 */
function askForColumns(desk: Desk, header: number, body: number[], named: Map<string, unknown>) {
  const { grid, columnOf, ask, show } = desk;
  const missing = SHEET_COLUMNS.filter((name) => !named.has(name));
  const used = new Set([header, ...body].flatMap((row) => grid.filled(row)));
  const unknown = [...used]
    .sort((a, b) => a - b)
    .map((column) => ({ row: header, column }))
    .filter((place) => !columnOf(place));
  if (missing.length > 0 && unknown.length > 0) {
    ask({ about: withLines(missing), why: "unknown_column", candidates: unknown.map(show) });
  }
}
