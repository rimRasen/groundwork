/**
 * The reader of M17.2 on every sheet we have: the second firm's as the data beside them says, and
 * ours as today's parser reads them. How it takes changed sheets: sheet-reader-changes.test.ts.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseWorkpaper, readSheet, type SheetParts } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildSecondFirm, partsFile, sheetFile } from "../scripts/second-firm-workpapers.js";
import { type ExerciseFile, readExerciseFiles } from "../src/exercises/file.js";
import { labelledDir } from "../src/labelled/format.js";
import { asContent, cellsOf, firstWords, forParser, readingOf, secondWords } from "./sheets.js";

type Expected = {
  sheet: string;
  answer: string;
  ask: { about: string[]; columns: string[] }[];
  parts: Record<string, unknown> & { table: { columns: object }; no_part_today?: object };
  not_found: string[];
};
const files = buildSecondFirm().flatMap(({ own, first }) =>
  [own, first].flatMap((one) => (one ? [one.file] : [])),
);
const expectedOf = (file: string) => parse(readFileSync(partsFile(file), "utf8")) as Expected;
const wordsFor = ({ sheet }: Expected) => (sheet === "WP" ? firstWords : secondWords);

/** The parts in the shape of the .parts.yaml. */
function asExpected(parts: SheetParts) {
  const { others, other_signoffs, lines, legend, unreconciled, ...rest } = parts;
  const flat = <T extends { others: object }>({ others, ...row }: T) => ({ ...row, ...others });
  const all = {
    ...{ ...rest, lines: lines.map(flat) },
    unreconciled: unreconciled && { label: unreconciled.label, ...unreconciled.amount },
    legend: legend?.rows,
    no_part_today: { ...others, ...other_signoffs },
  };
  return simple(all);
}
/** Without what isn't there, and a blank as "": the data writes both in several ways. */
function simple(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(simple);
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value).flatMap(([key, one]) => {
    if (key === "value") return [[key, one ?? ""]];
    const isNothing = one === null || one === undefined || JSON.stringify(one) === "{}";
    return isNothing ? [] : [[key, simple(one)]];
  });
  return Object.fromEntries(entries);
}

/** The draft with its problems, which the app only keeps as today's parser reads it. */
function planted(file: Extract<ExerciseFile, { type: "workpaper" }>) {
  const cells = structuredClone(file.clean);
  for (const change of file.plants.flatMap(({ changes }) => changes)) {
    const row = cells[Number(change.cell.slice(1)) - 1] ?? [];
    const column = change.cell.charCodeAt(0) - 65;
    row[column] =
      "to" in change ? change.to : String(row[column]).replace(change.find, () => change.put);
  }
  return cells;
}

describe("the second firm's sheets, and the same work in our layout", () => {
  it("are sixteen", () => expect(files).toHaveLength(16));

  it.each(files)("%s is read as its data says", async (file) => {
    const expected = expectedOf(file);
    const answer = readingOf(readSheet(await cellsOf(sheetFile(file)), wordsFor(expected)));
    expect(answer.answer).toBe(expected.answer);
    expect(asExpected(answer.workpaper)).toEqual(simple(expected.parts));
    expect([...answer.not_found].sort()).toEqual([...expected.not_found].sort());
  });

  it("asks which of two equal headers is whose, and names both", async () => {
    const answer = readSheet(await cellsOf(sheetFile("TQ10.xlsx")), secondWords);
    const [ask] = expectedOf("TQ10.xlsx").ask;
    expect(answer.answer === "ask" && answer.questions).toEqual([
      {
        ...{ about: expect.arrayContaining(ask?.about ?? []), why: "unknown_column" },
        candidates: ask?.columns.map((column) => ({ cell: `${column}11`, value: "Amount" })),
      },
    ]);
  });

  it("says which cells it didn't use", async () => {
    const unusedIn = async (file: string) =>
      readingOf(readSheet(await cellsOf(sheetFile(file)), secondWords)).unused.map(
        ({ cell }) => cell,
      );
    const always = ["A1", "A18", "B18", "C18"]; // the firm's name, and "Signed off, Initials, Date"
    expect(await unusedIn("TQ01.xlsx")).toEqual(always);
    expect(await unusedIn("TQ07.xlsx")).toEqual([
      ...["A1", "A11", "B11", "A12", "B12", "A21", "B21", "C21"],
    ]);
    const first = await cellsOf(sheetFile("TQ01-first-layout.xlsx"));
    expect(readingOf(readSheet(first, firstWords)).unused).toEqual([]);
  });
});

describe("our own layout, as today's parser reads it", () => {
  const labelled = readdirSync(join(labelledDir, "workpapers")).filter((name) =>
    name.endsWith(".xlsx"),
  );
  const exercises = readExerciseFiles().flatMap((one) =>
    one.type === "workpaper"
      ? [
          [`${one.id} without its problems`, one.clean] as const,
          [`${one.id} as a junior gets it`, planted(one)] as const,
        ]
      : [],
  );

  it.each(labelled)("%s", async (file) => {
    const cells = await cellsOf(join(labelledDir, "workpapers", file));
    const today = parseWorkpaper(forParser(cells));
    const answer = readSheet(cells, firstWords);
    expect(today.ok).toBe(true);
    expect(answer).toMatchObject({ answer: "read", not_found: [], unused: [] });
    expect(asContent(readingOf(answer).workpaper)).toEqual(today.ok && today.workpaper);
  });

  it("covers all labelled files and exercises", () => {
    expect(labelled).toHaveLength(98);
    expect(exercises).toHaveLength(30);
  });

  it.each(exercises)("%s", (_, cells) => {
    const today = parseWorkpaper(cells);
    const answer = readingOf(readSheet(cells, firstWords));
    expect(answer).toMatchObject({ answer: "read", unused: [] });
    expect(asContent(answer.workpaper)).toEqual(today.ok && today.workpaper);
  });

  it("the empty template people download", async () => {
    const template = fileURLToPath(
      new URL("../../web/public/workpaper-template.xlsx", import.meta.url),
    );
    expect(existsSync(template)).toBe(true);
    const cells = await cellsOf(template);
    const today = parseWorkpaper(forParser(cells));
    const answer = readingOf(readSheet(cells, firstWords));
    expect(answer).toMatchObject({ answer: "read", unused: [] });
    expect(asContent(answer.workpaper)).toEqual(today.ok && today.workpaper);
  });
});

describe("sheets in our layout that today's parser refuses", () => {
  const w01 = () => cellsOf(join(labelledDir, "workpapers", "W01.xlsx"));
  type Cells = Awaited<ReturnType<typeof w01>>;
  const rowOf = (cells: Cells, label: string) => cells.findIndex(([first]) => first === label);
  const put = (label: string, column: number, value: string) => (cells: Cells) => {
    const row = cells[rowOf(cells, label)];
    if (row) row[column] = value;
    return cells;
  };
  const without = (label: string) => (cells: Cells) =>
    cells.filter((_, i) => i !== rowOf(cells, label));

  it.each<[string, (cells: Cells) => Cells, object]>([
    ["reads one with a row more at the top", (cells) => [[], ...cells], { answer: "read" }],
    [
      "says that a part with an unknown label isn't there",
      put("Client", 0, "Customer"),
      { answer: "read", not_found: ["client"], unused: [{ cell: "A1" }, { cell: "B1" }] },
    ],
    [
      "says that a deleted part isn't there",
      without("Unreconciled difference"),
      { answer: "read", not_found: ["unreconciled"] },
    ],
    [
      "asks about an unknown header",
      put("Description", 2, "Client"),
      { answer: "ask", questions: [{ about: ["per_client"], candidates: [{ cell: "C9" }] }] },
    ],
    [
      "asks about words where an amount should be",
      put("Total", 2, "about 100"),
      { answer: "ask", questions: [{ about: ["per_client"], why: "not_a_number" }] },
    ],
    [
      "asks where the lines end without a total",
      without("Total"),
      { answer: "ask", questions: [{ about: ["totals", "lines"], why: "no_total" }] },
    ],
    [
      // Its text now stands under the legend, after a gap.
      "asks when the label of the conclusion is gone",
      without("Conclusion"),
      { answer: "ask", questions: [{ about: ["legend"] }], not_found: ["conclusion"] },
    ],
    [
      "refuses one without lines",
      (cells) => cells.filter((_, i) => i < 9 || i >= rowOf(cells, "Total")),
      { answer: "refused", why: "no_lines" },
    ],
  ])("%s", async (_, change, expected) => {
    const cells = change(await w01());
    expect(parseWorkpaper(forParser(cells)).ok).toBe(false);
    expect(readSheet(cells, firstWords)).toMatchObject(expected);
  });
});
