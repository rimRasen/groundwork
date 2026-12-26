/** The table of a sheet: its header, its columns by their words, and where its lines end. */
import type { Question } from "./answer.js";
import { asText, type Desk } from "./desk.js";
import type { Place } from "./grid.js";
import { asLabel, SHEET_COLUMNS, type SheetWords } from "./words.js";

/** Rows with the words of at least two columns. One word alone could be any text. */
export function headerRows({ grid, columnOf, choices }: Desk): number[] {
  const [chosen] = choices.cells("table", "header_row") ?? [];
  if (chosen) return [chosen.row];
  const rows: number[] = [];
  for (let row = 1; row <= grid.rows; row++) {
    const names = grid.filled(row).map((column) => columnOf({ row, column }));
    if (new Set(names.filter((name) => name !== undefined)).size > 1) rows.push(row);
  }
  return rows;
}

const MOST_ROWS = 30;
/** When no row has the firm's words: the rows with several texts, which could be the header. */
export function perhapsHeaders({ grid, show }: Desk): Question | undefined {
  const texts = (row: number) =>
    grid.filled(row).filter((column) => typeof grid.at({ row, column }) === "string");
  const rows = Array.from({ length: grid.rows }, (_, i) => i + 1);
  const candidates = rows.flatMap((row) => {
    const [first, ...more] = texts(row);
    return first !== undefined && more.length > 0 ? [show({ row, column: first })] : [];
  });
  if (candidates.length === 0) return undefined;
  const about = ["table"];
  return { about, why: "unknown_header", candidates: candidates.slice(0, MOST_ROWS) };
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
  const { grid, columnOf, ask, show, choices } = desk;
  const names = [...SHEET_COLUMNS, ...Object.keys(words.others.columns)];
  const chosen = new Map<string, number>();
  for (const name of names) {
    const [place] = choices.cells(name, "column") ?? [];
    if (place) chosen.set(name, place.column);
  }
  const taken = new Set(chosen.values());
  const named = new Map<string, number[]>();
  for (const column of grid.filled(header)) {
    const name = columnOf({ row: header, column });
    if (!name) continue;
    // What a person said about this column, or about this name, counts instead of the word.
    if (taken.has(column) || chosen.has(name) || choices.isAbsent(name)) continue;
    const places = named.get(name);
    // Not a new list each time: with thousands of columns, copying takes seconds.
    if (places) places.push(column);
    else named.set(name, [column]);
  }
  for (const [name, column] of chosen) named.set(name, [column]);
  const columns = new Map<string, number>();
  for (const [name, places] of named) {
    if (places.length === 1) columns.set(name, places[0] as number);
    else {
      const candidates = places.map((column) => show({ row: header, column }));
      ask({ about: withLines([name]), why: "several_labels", candidates });
    }
  }

  const [chosenTotal] = choices.cells("totals", "total") ?? [];
  const totals = chosenTotal
    ? [{ row: chosenTotal.row, column: columns.get("description") ?? chosenTotal.column }]
    : placesOfTotal(desk, words, header);
  const [total] = totals;
  const description = columns.get("description");
  const isCertain = totals.length === 1 && total?.column === description;
  const body =
    totals.length === 1 && total ? rowsUpTo(desk, header, total.row) : openBody(desk, header);
  askForColumns(desk, header, body, named, taken);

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
function askForColumns(
  desk: Desk,
  header: number,
  body: number[],
  named: Map<string, unknown>,
  taken: Set<number>,
) {
  const { grid, columnOf, ask, show, choices } = desk;
  const missing = SHEET_COLUMNS.filter((name) => !named.has(name) && !choices.isAbsent(name));
  const used = new Set([header, ...body].flatMap((row) => grid.filled(row)));
  const unknown = [...used]
    .sort((a, b) => a - b)
    .map((column) => ({ row: header, column }))
    .filter((place) => !columnOf(place) && !taken.has(place.column));
  if (missing.length > 0 && unknown.length > 0) {
    ask({ about: withLines(missing), why: "unknown_column", candidates: unknown.map(show) });
  }
}
