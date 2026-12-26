/**
 * What the reader makes of changed sheets (M17.2). Every change is made to sheets whose right
 * reading is known (sheet-reader.test.ts). The reader may give the same values, say that a part
 * isn't there, or ask. A different value without a word fails.
 * `SHOW_READER_COUNTS=1` prints how often it read, asked and refused.
 */
import { join } from "node:path";
import { readSheet, type SheetAnswer, type SheetCell, type SheetWords } from "@groundwork/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sheetFile } from "../scripts/second-firm-workpapers.js";
import { labelledDir } from "../src/labelled/format.js";
import { cellsOf, firstWords, readingOf, secondWords } from "./sheets.js";

type Sheet = {
  name: string;
  words: SheetWords;
  cells: SheetCell[][];
  /** Path → value of the right reading. */
  truth: Map<string, unknown>;
  /** Rows of the header and the total, and the last row of the table. Counted from 0. */
  header: number;
  total: number;
  end: number;
};

const FILES: [string, string, SheetWords][] = [
  ...["TQ01", "TQ02", "TQ03", "TQ04", "TQ05", "TQ06", "TQ07", "TQ08", "TQ09"].map(
    (id) => [id, sheetFile(`${id}.xlsx`), secondWords] as [string, string, SheetWords],
  ),
  ...["TQ01", "TQ02", "TQ03", "TQ06"].map(
    (id) =>
      [`${id} ours`, sheetFile(`${id}-first-layout.xlsx`), firstWords] as [
        string,
        string,
        SheetWords,
      ],
  ),
  ...["W01", "W06", "W20", "W38"].map(
    (id) =>
      [id, join(labelledDir, "workpapers", `${id}.xlsx`), firstWords] as [
        string,
        string,
        SheetWords,
      ],
  ),
];

/** Path → value of all parts, without cells and rows, which may move. */
function valuesOf(answer: SheetAnswer): Map<string, unknown> {
  const { workpaper } = readingOf(answer);
  const values = new Map<string, unknown>();
  const add = (path: string, value: unknown) => {
    if (value === null || value === undefined) return;
    if (typeof value !== "object") return;
    if ("value" in value) values.set(path, value.value);
    if ("means" in value) values.set(`${path}.means`, value.means);
    if ("value" in value) return;
    for (const [key, one] of Object.entries(value)) add(path ? `${path}.${key}` : key, one);
  };
  const { lines, legend, table: _, ...parts } = workpaper;
  add("", parts);
  // Each column as a whole, so that a line or mark too many or too few is a difference as well.
  const columns = new Set(
    lines.flatMap(({ row: _, others, ...line }) => [...Object.keys(line), ...Object.keys(others)]),
  );
  for (const name of columns) {
    const column = lines.map((line) => ({ ...line, ...line.others }) as Record<string, unknown>);
    values.set(`lines.${name}`, JSON.stringify(column.map((line) => valueIn(line[name]))));
  }
  if (legend) {
    const rows = legend.rows.map(({ symbol, meaning }) => [symbol.value, meaning.value]);
    values.set("legend", JSON.stringify(rows));
  }
  return values;
}
const valueIn = (found: unknown) => (found as { value: unknown } | undefined)?.value;

/** What an answer has to name if this value isn't in it. */
function namesFor(path: string): string[] {
  const names = path.split(".").filter((name) => !["others", "other_signoffs"].includes(name));
  if (path === "trial_balance.reference") return [...names, "source"];
  if (path.endsWith(".amount")) return [...names, "per_client", "per_audit", "difference"];
  return names;
}

let sheets: Sheet[] = [];
beforeAll(async () => {
  sheets = await Promise.all(
    FILES.map(async ([name, file, words]) => {
      const cells = await cellsOf(file);
      const answer = readingOf(readSheet(cells, words));
      const { table, totals, trial_balance, unreconciled } = answer.workpaper;
      if (answer.answer !== "read" || !table || !totals) throw new Error(`${name} isn't read`);
      const last = Math.max(totals.row, trial_balance?.row ?? 0, unreconciled?.row ?? 0);
      return {
        ...{ name, words, cells, truth: valuesOf(answer) },
        ...{ header: table.header_row - 1, total: totals.row - 1, end: last - 1 },
      };
    }),
  );
});

type Count = { same: number; missing: number; ask: number; refused: number; wrong: string[] };
const counts = new Map<string, Count>();

/** Reads a changed sheet and compares it with the right reading. */
function judge(
  change: string,
  sheet: Sheet,
  cells: SheetCell[][],
  what: string,
  truth = sheet.truth,
) {
  const answer = readSheet(cells, sheet.words);
  const count = counts.get(change) ?? { same: 0, missing: 0, ask: 0, refused: 0, wrong: [] };
  counts.set(change, count);
  if (answer.answer === "refused") {
    count.refused++;
    return answer;
  }
  const values = valuesOf(answer);
  const about = answer.answer === "ask" ? answer.questions.flatMap((one) => one.about) : [];
  const told = new Set([...answer.not_found, ...about]);
  const paths = [...new Set([...truth.keys(), ...values.keys()])];
  const isGone = (path: string) =>
    !values.has(path) && namesFor(path).some((name) => told.has(name));
  const different = paths.filter(
    (path) => !isGone(path) && JSON.stringify(values.get(path)) !== JSON.stringify(truth.get(path)),
  );
  if (answer.answer === "ask") count.ask++;
  else if (paths.some(isGone)) count.missing++;
  else count.same++;
  for (const path of different) {
    const values_ = `${values.get(path)} instead of ${truth.get(path)}`;
    count.wrong.push(
      `${change} | ${sheet.name} | ${what} | ${answer.answer} | ${path}: ${values_}`,
    );
  }
  return answer;
}
const wrongIn = (change: string) => counts.get(change)?.wrong ?? [];

afterAll(() => {
  if (!process.env.SHOW_READER_COUNTS) return;
  const rows = [...counts].map(([change, { wrong, ...count }]) => ({
    ...{ change, ...count, wrong: wrong.length },
  }));
  console.table(rows);
});

const width = (cells: SheetCell[][]) => Math.max(...cells.map((row) => row.length));
const inserted = (cells: SheetCell[][], at: number, ...rows: SheetCell[][]) => [
  ...cells.slice(0, at),
  ...rows,
  ...cells.slice(at),
];
const withCell = (cells: SheetCell[][], row: number, column: number, value: SheetCell) =>
  cells.map((one, i) => (i === row ? Object.assign([...one], { [column]: value }) : one));
const labelsOf = ({ words }: Sheet) =>
  [words.parts, words.others.parts, words.others.signoffs]
    .flatMap((one) => Object.values(one))
    .flat();
const columnWordsOf = ({ words }: Sheet) =>
  [words.columns, words.others.columns].flatMap((one) => Object.values(one)).flat();
/** Every cell that holds one of these texts. */
function placesOf(cells: SheetCell[][], texts: string[]) {
  return cells.flatMap((row, r) =>
    row.flatMap((cell, c) =>
      typeof cell === "string" && texts.includes(cell) ? [{ row: r, column: c, text: cell }] : [],
    ),
  );
}
const swap = (row: SheetCell[], a: number, b: number) =>
  Object.assign([...row], { [a]: row[b] ?? null, [b]: row[a] ?? null });
const pairsOf = (count: number) =>
  Array.from({ length: count }, (_, a) =>
    Array.from({ length: count - a - 1 }, (_, i) => [a, a + 1 + i] as const),
  ).flat();

describe("a changed sheet gives the same values, a question, or what is missing", () => {
  const ROWS: Record<string, SheetCell[]> = {
    "an empty row": [],
    "a row with a note": ["Note to file", "Agreed with Dana by phone"],
    "a row that begins like a label": ["Prepared by client", "List received"],
    "a row with a number": ["Accounts last year", 398200],
    "a row with a text alone": ["See the memo on file"],
    "a row with a text in B": [null, "See the memo on file"],
  };
  it.each(Object.entries(ROWS))("%s, at every place outside of the table", (name, row) => {
    for (const sheet of sheets) {
      for (let at = 0; at <= sheet.cells.length; at++) {
        if (at > sheet.header && at <= sheet.total) continue;
        judge(`inserted: ${name}`, sheet, inserted(sheet.cells, at, row), `row ${at + 1}`);
      }
    }
    const wrong = wrongIn(`inserted: ${name}`);
    // Our conclusion stands below its label, so a text in between or right after belongs to it.
    const isMore = (one: string) => one.includes("| read | conclusion: See the memo on file");
    const isAfter = (one: string) =>
      /\| read \| conclusion: .*\nSee the memo on file instead/s.test(one);
    expect(wrong.filter((one) => !isMore(one) && !isAfter(one))).toEqual([]);
    expect(wrong).toHaveLength(name === "a row with a text alone" ? 16 : 0);
  });

  it("an empty row at every place inside the table", () => {
    const change = "an empty row inside the table";
    for (const sheet of sheets) {
      for (let at = sheet.header + 1; at <= sheet.total; at++) {
        judge(change, sheet, inserted(sheet.cells, at, []), `row ${at + 1}`);
      }
    }
    expect(wrongIn(change)).toEqual([]);
    expect(counts.get(change)).toMatchObject({ missing: 0, ask: 0, refused: 0 });
  });

  it("every pair of columns swapped, in the table", () => {
    const change = "two columns swapped in the table";
    for (const sheet of sheets) {
      for (const [a, b] of pairsOf(width(sheet.cells))) {
        const cells = sheet.cells.map((row, i) =>
          i >= sheet.header && i <= sheet.end ? swap(row, a, b) : row,
        );
        judge(change, sheet, cells, `${a} and ${b}`);
      }
    }
    expect(wrongIn(change)).toEqual([]);
    expect(counts.get(change)).toMatchObject({ missing: 0, ask: 0, refused: 0 });
  });

  it("every pair of columns swapped, in the whole sheet", () => {
    const change = "two columns swapped in the whole sheet";
    for (const sheet of sheets) {
      for (const [a, b] of pairsOf(width(sheet.cells))) {
        const cells = sheet.cells.map((row) => swap(row, a, b));
        judge(change, sheet, cells, `${a} and ${b}`);
      }
    }
    const wrong = wrongIn(change);
    expect(wrong.filter((one) => one.includes("| read |"))).toEqual([]);
    // The second firm's labels stand in A and F, their values in B and G. With just A and F, or
    // just B and G, swapped, the sheet itself says "W/P: Brindlecove Outfitters". It still asks.
    expect(wrong.filter((one) => !/\| (0 and 5|1 and 6) \|/.test(one))).toEqual([]);
  });

  it("each label and each header removed", () => {
    for (const sheet of sheets) {
      for (const [change, words] of [
        ["a label removed", labelsOf(sheet)],
        ["a header removed", columnWordsOf(sheet)],
      ] as const) {
        for (const { row, column, text } of placesOf(sheet.cells, words)) {
          judge(change, sheet, withCell(sheet.cells, row, column, null), text);
          const other = withCell(sheet.cells, row, column, "Something else");
          judge(change.replace("removed", "renamed"), sheet, other, text);
        }
      }
      for (const { row, text } of placesOf(sheet.cells, labelsOf(sheet))) {
        const cells = sheet.cells.filter((_, i) => i !== row);
        // Its whole row is gone, so its other values are too: only a wrong value counts.
        judge("the row of a label deleted", sheet, cells, text);
      }
    }
    for (const change of ["a label removed", "a header removed", "a label renamed"]) {
      expect(wrongIn(change)).toEqual([]);
    }
    expect(wrongIn("a header renamed")).toEqual([]);
    expect(wrongIn("the row of a label deleted")).toEqual([]);
  });

  it("each label and each header twice", () => {
    for (const sheet of sheets) {
      const { cells, header, end } = sheet;
      for (const { text } of placesOf(cells, labelsOf(sheet))) {
        judge("a label twice", sheet, [[text], [], ...cells], `${text} at the top`);
        judge("a label twice", sheet, [[text, "Another"], ...cells], `${text} with a value`);
        judge("a label twice", sheet, [...cells, [], [text]], `${text} at the end`);
        judge("a label twice", sheet, [...cells, [text, "Another"]], `${text} below`);
      }
      const at = width(cells);
      for (const { column, text } of placesOf([cells[header] ?? []], columnWordsOf(sheet))) {
        const twice = cells.map((row, i) => {
          if (i < header || i > end) return row;
          const own = row[column];
          const copy = i === header ? text : typeof own === "number" ? own + 1 : own;
          return Object.assign([...row], { [at]: copy ?? null });
        });
        judge("a header twice", sheet, twice, text);
      }
    }
    expect(wrongIn("a label twice")).toEqual([]);
    expect(wrongIn("a header twice")).toEqual([]);
    // Two candidates are always a question. Only for the total, one above the table can't be it.
    const { same, missing } = counts.get("a label twice") as Count;
    expect({ same, missing }).toEqual({ same: sheets.length * 2, missing: 0 });
    expect(counts.get("a header twice")).toMatchObject({ same: 0, missing: 0, refused: 0 });
  });

  it("the text of a label or header as the value of every other part", () => {
    const change = "a label's text as a value";
    for (const sheet of sheets) {
      const { workpaper } = readingOf(readSheet(sheet.cells, sheet.words));
      const { client, title, reference, objective, conclusion, preparer, lines } = workpaper;
      const [line] = lines;
      const cells: [string, string | undefined][] = [
        ...Object.entries({ client, title, reference, objective, conclusion }).map(
          ([path, found]) => [path, found?.cell] as [string, string | undefined],
        ),
        ["preparer.initials", preparer?.initials.cell],
        ...(["description", "source", "tick"] as const).map(
          (name) => [`lines.${name}`, line?.[name]?.cell] as [string, string | undefined],
        ),
      ];
      for (const [path, cell] of cells) {
        if (!cell) continue;
        const [row, column] = [Number(cell.slice(1)) - 1, cell.charCodeAt(0) - 65];
        for (const text of [...labelsOf(sheet), ...columnWordsOf(sheet)]) {
          const truth = new Map(sheet.truth);
          if (path.startsWith("lines.")) {
            const [, ...others] = JSON.parse(String(truth.get(path)));
            truth.set(path, JSON.stringify([text, ...others]));
          } else truth.set(path, text);
          judge(
            change,
            sheet,
            withCell(sheet.cells, row, column, text),
            `${text} as ${path}`,
            truth,
          );
        }
      }
    }
    expect(wrongIn(change)).toEqual([]);
  });

  it("empty rows, a title and a merged title at the top", () => {
    const change = "rows at the top";
    for (const sheet of sheets) {
      const { cells } = sheet;
      judge(change, sheet, [[], [], [], ...cells], "empty");
      judge(change, sheet, [["Some Firm LLP"], [], ...cells], "title");
      // The other cells of a merged range are empty.
      judge(change, sheet, [["Some Firm LLP", null, null, null], [], [], ...cells], "merged");
      judge(change, sheet, [[null, null, "Audit 2026"], [], ...cells], "in C");
    }
    expect(wrongIn(change)).toEqual([]);
    expect(counts.get(change)).toMatchObject({ missing: 0, ask: 0, refused: 0 });
  });

  it("the other firm's words find no table", () => {
    for (const sheet of sheets) {
      const words = sheet.words === firstWords ? secondWords : firstWords;
      judge("the other firm's words", { ...sheet, words }, sheet.cells, "");
    }
    expect(counts.get("the other firm's words")).toMatchObject({ refused: sheets.length });
  });
});
