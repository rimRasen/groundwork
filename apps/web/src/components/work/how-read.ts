/** Which cell of a sheet in any layout is which part, for "How your sheet was read" (M17.6). Pure. */
import { placeOf, type SheetLayout } from "@groundwork/core";
import type { OtherSheet } from "./any-rows";

type Value = string | number | null;
export type ReadColumn = {
  letter: string;
  /** The firm's header. */
  word: string;
  /** Ours, or the firm's for a column of its own. */
  name: string;
  /** What stands in the first line: that shows two mixed up amounts sooner than a header. */
  first: Value;
};
export type ReadPart = {
  name: string;
  word: string;
  cells: string[];
  /** What is filled in. */
  values: (string | number)[];
  /** Which day its date means. */
  day?: string | undefined;
};

export function howRead(sheet: OtherSheet): { columns: ReadColumn[]; parts: ReadPart[] } {
  const { layout } = sheet;
  const [line] = sheet.lines;
  const ownLine = layout.own.lines.filter(({ row }) => row === line?.row);
  const columns = Object.entries(layout.columns).map(([name, { letter, word }]) => ({
    ...{ letter, word, name },
    first:
      line && name in line
        ? (line[name as "per_client"] as Value)
        : (ownLine.find(({ column }) => column === name)?.value ?? null),
  }));
  return {
    columns: columns.sort((a, b) => columnOf(`${a.letter}1`) - columnOf(`${b.letter}1`)),
    parts: partsIn(sheet).sort((a, b) => positionOf(a) - positionOf(b)),
  };
}

const columnOf = (cell: string) => placeOf(cell).column;
/** Rows first, as people read. No sheet has more columns than this. */
const positionOf = ({ cells: [first = "A1"] }: ReadPart) =>
  placeOf(first).row * 20_000 + columnOf(first);

function partsIn(sheet: OtherSheet): ReadPart[] {
  const { layout, header, signoff, totals, trial_balance, unreconciled, legend } = sheet;
  const amounts = (["per_audit", "per_client", "difference"] as const).flatMap((name) => {
    const { letter } = layout.columns[name] ?? {};
    return letter ? [{ cell: `${letter}${totals.row}`, value: totals[name] }] : [];
  });
  const valuesOf: Record<keyof SheetLayout["parts"], Value[]> = {
    ...{ client: [header.client], title: [header.title], reference: [header.reference] },
    ...{ period_end: [header.period_end], objective: [header.objective] },
    conclusion: [sheet.conclusion.text],
    preparer: [signoff.preparer.initials, signoff.preparer.date],
    reviewer: [signoff.reviewer.initials, signoff.reviewer.date],
    totals: amounts.map(({ value }) => value),
    // Its row has a reference and a mark too, but it is the amount that people have to compare.
    trial_balance: [trial_balance.amount],
    unreconciled: [unreconciled.amount],
    legend: legend.map(({ symbol }) => symbol),
  };
  const part = (
    name: string,
    word: string,
    cells: (string | null)[],
    values: Value[],
  ): ReadPart => ({
    ...{ name, word, cells: cells.filter((cell) => cell !== null) },
    values: values.flatMap((value) => (value === null || value === "" ? [] : [value])),
    day: layout.days[name],
  });
  return [
    ...Object.entries(layout.parts).map(([key, { word, cells }]) => {
      const name = key as keyof typeof valuesOf;
      const shown = {
        totals: amounts.map(({ cell }) => cell),
        trial_balance: cells.slice(1, 2),
        // Each mark, without its meaning.
        legend: cells.filter((_, i) => i % 2 === 0),
      }[name as string];
      return part(name, word, shown ?? cells, valuesOf[name]);
    }),
    ...Object.entries(layout.own.fields).map(([name, { word, cells, value }]) =>
      part(name, word, cells, [value]),
    ),
    ...Object.entries(layout.own.signoffs).map(([name, { word, initials, date }]) =>
      part(name, word, [initials.cell, date.cell], [initials.value, date.value]),
    ),
  ];
}
