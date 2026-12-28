/** Where the firm's words stand on this sheet, and which of them are labels. */
import type { Desk } from "./desk.js";
import type { Place } from "./grid.js";
import type { Table } from "./table.js";
import type { SheetWords } from "./words.js";

export type Labels = {
  /** The one place of this part's label. Without one, says so or asks. */
  find: (name: string) => Place | undefined;
  /** Where the word stands, wherever that is: for a part whose value a person pointed at. */
  word: (name: string) => Place | undefined;
  isLabel: (place: Place) => boolean;
  /** A row that ends any text above it: of the table, or with a label. */
  isBoundary: (row: number) => boolean;
  /** The cell is beside a label, so it is that label's value. */
  isValue: (place: Place) => boolean;
  notFound: string[];
};

/** Read by column, so their label stands in the column of the descriptions. */
const TABLE_ROWS = ["trial_balance", "unreconciled"];

export function labelsOf(desk: Desk, table: Table, words: SheetWords): Labels {
  const { grid, labelAt, ask, show, choices } = desk;
  const { header, end } = table;
  const description = table.columns.get("description");
  const notFound: string[] = [];

  const isRowLabel = ({ row, column }: Place) =>
    row > header && column === description && TABLE_ROWS.includes(labelAt({ row, column }) ?? "");
  const tableRows = new Set<number>();
  for (let row = header; row <= grid.rows; row++) {
    const isIn = row <= end || (description && isRowLabel({ row, column: description }));
    if (isIn) tableRows.add(row);
  }
  /** "Client" as the source of a line says where a figure is from. */
  const isTableValue = ({ row, column }: Place) => tableRows.has(row) && column !== description;
  const isLabel = (place: Place) =>
    labelAt(place) !== undefined && !isTableValue(place) && !choices.isValue(place);

  const places = new Map<string, Place[]>();
  const inTable = new Map<string, Place[]>();
  for (let row = 1; row <= grid.rows; row++) {
    if (row === header) continue;
    for (const column of grid.filled(row)) {
      const name = labelAt({ row, column });
      if (!name || choices.isValue({ row, column })) continue;
      const list = isLabel({ row, column }) ? places : inTable;
      const known = list.get(name);
      if (known) known.push({ row, column });
      else list.set(name, [{ row, column }]);
    }
  }

  /** A label's word among the lines: whether that row is a line is then open as well. */
  const aboutOf = (name: string, found: Place[]) =>
    found.some(({ row }) => row > header && row < end) ? [name, "lines"] : [name];

  function find(name: string): Place | undefined {
    if (choices.isAbsent(name)) {
      notFound.push(name);
      return undefined;
    }
    const [chosen] = choices.cells(name, "label") ?? [];
    const [place, ...more] = chosen ? [chosen] : (places.get(name) ?? []);
    if (!place) {
      const elsewhere = inTable.get(name);
      if (elsewhere) {
        ask({ about: [name], why: "unexpected_place", candidates: elsewhere.map(show) });
      } else notFound.push(name);
      return undefined;
    }
    if (more.length > 0) {
      const all = [place, ...more];
      ask({ about: aboutOf(name, all), why: "several_labels", candidates: all.map(show) });
      return undefined;
    }
    if (TABLE_ROWS.includes(name) ? !isRowLabel(place) : tableRows.has(place.row)) {
      const about = aboutOf(name, [place]);
      ask({ about, why: "unexpected_place", candidates: [show(place)] });
      return undefined;
    }
    return place;
  }

  const signoffs = new Set(["preparer", "reviewer", ...Object.keys(words.others.signoffs)]);
  const left = ({ row, column }: Place, by: number) => ({ row, column: column - by });
  return {
    ...{ find, isLabel, notFound },
    word: (name) =>
      choices.cells(name, "label")?.[0] ?? places.get(name)?.[0] ?? inTable.get(name)?.[0],
    isBoundary: (row) =>
      tableRows.has(row) || grid.filled(row).some((column) => isLabel({ row, column })),
    isValue: (place) =>
      isLabel(left(place, 1)) ||
      (isLabel(left(place, 2)) && signoffs.has(labelAt(left(place, 2)) ?? "")),
  };
}
