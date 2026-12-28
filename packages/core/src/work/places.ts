/**
 * Which cell of a workpaper is what, in our template and in any other layout (M17.5). Whatever
 * names a cell asks here: the checks, the marks, the mentor, and what people point at.
 */
import type { Location } from "../playbook/index.js";
import type { SheetLayout } from "./layout.js";
import { columnName, placeOf } from "./sheet/grid.js";
import { OUR_SETTINGS, type SheetName } from "./sheet/settings.js";
import { SHEET_COLUMNS, SHEET_FIELDS, SHEET_SIGNOFFS, type SheetPart } from "./sheet/words.js";
import type { WorkpaperContent } from "./workpaper.js";

export type InSheet = {
  cell: string;
  /** Such as "client", "preparer.date", "totals.per_client" or "lines.source". */
  part: string;
  /** Only for the lines of the table and the entries of the legend. */
  row?: number;
  location: Location;
  value: string;
};
export type SheetPlaces = {
  /** Whether the sheet has this part or column at all, blank or not. */
  has: (name: SheetName) => boolean;
  /** The cell of a part. Undefined when the sheet has none for it. */
  cell: (part: string, row?: number) => string | undefined;
  /** Every cell of a part, empty ones too, by its name. Not the headings of the table. */
  at: ReadonlyMap<string, InSheet>;
};

/** Also one that came without its answers and its unused cells, as everybody but the junior gets it. */
export type PlacedSheet = Omit<WorkpaperContent, "layout"> & {
  layout?: Pick<SheetLayout, "columns" | "parts" | "own"> | undefined;
};

type Placed = { label?: string; word: string; cells: (string | null)[] };
type Places = Pick<SheetLayout, "columns" | "own"> & { parts: Partial<Record<SheetPart, Placed>> };

const NOTHING_OWN: SheetLayout["own"] = { fields: {}, signoffs: {}, lines: [] };
export const wordFor = (name: SheetName) => {
  const { parts, columns } = OUR_SETTINGS.words;
  return { ...parts, ...columns }[name]?.[0] ?? name;
};
export const OUR_COLUMNS: SheetLayout["columns"] = Object.fromEntries(
  SHEET_COLUMNS.map((name, i) => [name, { letter: columnName(i + 1), word: wordFor(name) }]),
);
/** The header fields of our template, from row 1 on. The sign-off follows below. */
const OUR_FIELDS = ["client", "period_end", "reference", "title", "objective"] as const;

/** Our template, with the rows of this sheet. */
function ourPlaces(content: PlacedSheet): Places {
  const { totals, trial_balance: balance, unreconciled, legend, conclusion } = content;
  const fields = OUR_FIELDS.map((name, i) => [name, [`B${i + 1}`]] as const);
  const signoffs = SHEET_SIGNOFFS.map((name, i) => [name, [`B${i + 6}`, `C${i + 6}`]] as const);
  const above = [...fields, ...signoffs].map(
    ([name, cells], i) => [name, { label: `A${i + 1}`, word: wordFor(name), cells }] as const,
  );
  const below = (name: SheetPart, row: number, cells: string[]) => ({
    [name]: { label: `A${row}`, word: wordFor(name), cells },
  });
  return {
    ...{ columns: OUR_COLUMNS, own: NOTHING_OWN },
    parts: {
      ...Object.fromEntries(above),
      ...below("totals", totals.row, []),
      ...below("trial_balance", balance.row, [
        `B${balance.row}`,
        `D${balance.row}`,
        `F${balance.row}`,
      ]),
      ...below("unreconciled", unreconciled.row, [`D${unreconciled.row}`]),
      legend: {
        word: wordFor("legend"),
        cells: legend.flatMap(({ row }) => [`A${row}`, `B${row}`]),
      },
      conclusion: { word: wordFor("conclusion"), cells: [`A${conclusion.row}`] },
    },
  };
}

const LOCATION_OF: Partial<Record<string, Location>> = {
  objective: "wp.header.objective",
  conclusion: "wp.conclusion",
  preparer: "wp.signoff.preparer",
  reviewer: "wp.signoff.reviewer",
};
const AMOUNTS = ["per_client", "per_audit", "difference"] as const;
const text = (value: string | number | null | undefined) => String(value ?? "");

export function placesOf(content: PlacedSheet): SheetPlaces {
  const { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion } =
    content;
  const isOurs = !content.layout;
  const { parts, columns, own } = content.layout ?? ourPlaces(content);
  const at = new Map<string, InSheet>();
  const cells = new Map<string, string>();
  const keyOf = (part: string, row?: number) => (row === undefined ? part : `${part} ${row}`);
  const add = (
    cell: string | null | undefined,
    part: string,
    location: Location,
    value: string | number | null | undefined,
    row?: number,
  ) => {
    if (!cell) return;
    cells.set(keyOf(part, row), cell);
    at.set(cell, {
      cell,
      part,
      ...(row === undefined ? {} : { row }),
      location,
      value: text(value),
    });
  };
  const label = (name: string, placed: Pick<Placed, "label" | "word">, location: Location) =>
    add(placed.label, `${name}.label`, location, placed.word);
  /** The rest of a row, so that people can point at what is empty. */
  const blanks = (name: string, row: number, location: Location, names: readonly string[]) => {
    for (const column of names) {
      const { letter } = columns[column] ?? {};
      if (!letter) continue;
      const cell = `${letter}${row}`;
      if (at.has(cell)) cells.set(`${name}.${column}`, cell);
      else add(cell, `${name}.${column}`, location, "");
    }
  };

  const values = { ...header, conclusion: conclusion.text };
  for (const name of SHEET_FIELDS) {
    const placed = parts[name];
    if (!placed) continue;
    const location = LOCATION_OF[name] ?? "wp.header";
    label(name, placed, location);
    // A text over several rows is one text, whichever of its cells somebody points at.
    placed.cells.forEach((cell, i) => {
      add(cell, i === 0 ? name : `${name}.${i + 1}`, location, values[name]);
    });
  }
  for (const name of SHEET_SIGNOFFS) {
    const placed = parts[name];
    if (!placed) continue;
    const location = LOCATION_OF[name] as Location;
    label(name, placed, location);
    const [initials, date] = placed.cells;
    add(initials, `${name}.initials`, location, signoff[name].initials);
    add(date, `${name}.date`, location, signoff[name].date);
    const { row } = placeOf(placed.label ?? "A1");
    if (isOurs) blanks(name, row, location, ["per_audit", "difference", "tick"]);
  }
  for (const line of lines) {
    for (const name of SHEET_COLUMNS) {
      const letter = columns[name]?.letter;
      const location = name === "tick" ? "wp.lines.tick" : "wp.lines";
      add(letter && `${letter}${line.row}`, `lines.${name}`, location, line[name], line.row);
    }
  }
  for (const { row, column, value } of own.lines) {
    const letter = columns[column]?.letter;
    add(letter && `${letter}${row}`, `lines.${column}`, "wp.lines", value, row);
  }
  if (parts.totals) {
    label("totals", parts.totals, "wp.totals");
    for (const name of [...AMOUNTS, "tick"] as const) {
      const letter = columns[name]?.letter;
      add(letter && `${letter}${totals.row}`, `totals.${name}`, "wp.totals", totals[name]);
    }
    blanks("totals", totals.row, "wp.totals", SHEET_COLUMNS);
  }
  if (parts.trial_balance) {
    label("trial_balance", parts.trial_balance, "wp.totals");
    const [reference, amount, tick] = parts.trial_balance.cells;
    add(reference, "trial_balance.reference", "wp.totals", trial_balance.reference);
    add(amount, "trial_balance.amount", "wp.totals", trial_balance.amount);
    add(tick, "trial_balance.tick", "wp.totals", trial_balance.tick);
    blanks("trial_balance", trial_balance.row, "wp.totals", SHEET_COLUMNS);
  }
  if (parts.unreconciled) {
    label("unreconciled", parts.unreconciled, "wp.totals");
    add(parts.unreconciled.cells[0], "unreconciled.amount", "wp.totals", unreconciled.amount);
    blanks("unreconciled", unreconciled.row, "wp.totals", SHEET_COLUMNS);
  }
  if (parts.legend) {
    label("legend", parts.legend, "wp.legend");
    legend.forEach(({ row, symbol, meaning }, i) => {
      add(parts.legend?.cells[2 * i], "legend.symbol", "wp.legend", symbol, row);
      add(parts.legend?.cells[2 * i + 1], "legend.meaning", "wp.legend", meaning, row);
    });
  }
  for (const [name, field] of Object.entries(own.fields)) {
    label(`own.${name}`, field, "wp.header");
    field.cells.forEach((cell, i) => {
      add(cell, i === 0 ? `own.${name}` : `own.${name}.${i + 1}`, "wp.header", field.value);
    });
  }
  // The nearest place that findings can have: another signature after the preparer's.
  for (const [name, signed] of Object.entries(own.signoffs)) {
    label(`own.${name}`, signed, "wp.signoff.reviewer");
    for (const one of ["initials", "date"] as const) {
      const { cell, value } = signed[one];
      add(cell, `own.${name}.${one}`, "wp.signoff.reviewer", value);
    }
  }
  return {
    has: (name) => name in parts || name in columns,
    cell: (part, row) => cells.get(keyOf(part, row)),
    at,
  };
}

/** What the sheet says, without where it says it. */
export function valuesOf({ layout, ...content }: WorkpaperContent) {
  if (!layout) return content;
  const { fields, signoffs, lines } = layout.own;
  return {
    ...content,
    own: {
      fields: Object.entries(fields).map(([name, { value }]) => [name, value]),
      signoffs: Object.entries(signoffs).map(([name, { initials, date }]) => [
        ...[name, initials.value, date.value],
      ]),
      lines: lines.map(({ row, column, value }) => ({ row, column, value })),
    },
  };
}

/** The place in the other version: the same part, in the row that this one became. */
export function followCell(
  { part, row }: InSheet,
  now: SheetPlaces,
  rows: { lines: Map<number, number>; legend: Map<number, number> },
): string | undefined {
  if (row === undefined) return now.cell(part);
  const next = rows[part.startsWith("legend.") ? "legend" : "lines"].get(row);
  return next === undefined ? undefined : now.cell(part, next);
}
