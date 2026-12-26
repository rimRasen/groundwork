/**
 * The reader's rules, each on a small sheet (M17.2). On real files: sheet-reader.test.ts and
 * sheet-reader-changes.test.ts in apps/api/test.
 */
import { describe, expect, it } from "vitest";
import { readSheet, type SheetAnswer, type SheetCell, SheetWordsSchema } from "./index.js";

const WORDS = {
  parts: {
    client: "Client",
    period_end: "Period end",
    title: ["Title", "Subject"],
    objective: "Objective",
    preparer: "Prepared by",
    reviewer: "Reviewed by",
    totals: "Total",
    trial_balance: "Per ledger",
    unreconciled: "Unreconciled",
    legend: "Legend",
    conclusion: "Conclusion",
  },
  columns: {
    description: "Item",
    source: "Source",
    per_client: "Per client",
    per_audit: "Per audit",
    difference: "Difference",
    tick: "Tick",
  },
  difference_is: "per_client - per_audit",
  dates: "day.month.year",
};
const words = SheetWordsSchema.parse(WORDS);
const wordsWith = (change: object) => SheetWordsSchema.parse({ ...WORDS, ...change });

const sheet = (): SheetCell[][] => [
  ["Client", "Tidewater Bakeries Ltd"],
  ["Period end", "31.12.2026"],
  ["Title", "Cash"],
  ["Objective", "To confirm that cash exists."],
  ["Prepared by", "LF", "08.01.2027"],
  ["Reviewed by"],
  [],
  ["Item", "Source", "Per client", "Per audit", "Difference", "Tick"],
  ["Current account", "C-2", 100, 90, 10, "✓"],
  ["Petty cash", null, 5, 5, 0, null],
  ["Total", null, 105, 95, 10, "^"],
  ["Per ledger", "B-1", null, 95, null, "T"],
  ["Unreconciled", null, null, 0],
  [],
  ["Legend"],
  ["✓", "Agreed"],
  ["^", "Added up"],
  [],
  ["Conclusion"],
  ["Cash exists."],
  ["It is complete."],
];
/** The sheet with rows replaced, counted from 1. */
const changed = (rows: Record<number, SheetCell[]>) => sheet().map((row, i) => rows[i + 1] ?? row);
const insert = (after: number, ...rows: SheetCell[][]) => [
  ...sheet().slice(0, after),
  ...rows,
  ...sheet().slice(after),
];
const asked = (answer: SheetAnswer) =>
  answer.answer === "ask"
    ? answer.questions.map(({ about, why, candidates }) => ({
        ...{ about, why, cells: candidates.map(({ cell }) => cell) },
      }))
    : answer;
const parts = (answer: SheetAnswer) => {
  if (answer.answer !== "read") throw new Error(JSON.stringify(asked(answer)));
  return answer.workpaper;
};

describe("reading a sheet", () => {
  it("finds every part with its cells", () => {
    const answer = readSheet(sheet(), words);
    expect(answer).toMatchObject({ answer: "read", not_found: ["reference"], unused: [] });
    expect(parts(answer)).toMatchObject({
      client: { label: "A1", cell: "B1", value: "Tidewater Bakeries Ltd" },
      reference: null,
      period_end: { cell: "B2", value: "31.12.2026", means: "2026-12-31" },
      preparer: {
        label: "A5",
        initials: { cell: "B5" },
        date: { cell: "C5", means: "2027-01-08" },
      },
      reviewer: { initials: { cell: "B6", value: null }, date: { cell: "C6", means: null } },
      table: { header_row: 8, columns: { description: "A", per_client: "C" } },
      lines: [
        { row: 9, per_client: { cell: "C9", value: 100 } },
        { row: 10, source: { cell: "B10", value: null } },
      ],
      totals: { label: "A11", row: 11, difference: { cell: "E11", value: 10 } },
      trial_balance: { row: 12, reference: { cell: "B12" }, amount: { cell: "D12", value: 95 } },
      unreconciled: { row: 13, amount: { cell: "D13", value: 0 } },
      legend: { rows: [{ row: 16, symbol: { value: "✓" } }, { meaning: { cell: "B17" } }] },
      conclusion: { cell: "A20", more_cells: ["A21"], value: "Cash exists.\nIt is complete." },
    });
  });

  it("compares labels without case, spaces and a colon, and only as whole texts", () => {
    const answer = readSheet(
      changed({ 1: [" CLIENT :", "Tidewater"], 3: ["Subject", "Cash"], 7: ["Client list", "Yes"] }),
      words,
    );
    expect(parts(answer)).toMatchObject({ client: { value: "Tidewater" }, title: { cell: "B3" } });
    expect(answer).toMatchObject({ unused: [{ cell: "A7" }, { cell: "B7" }] });
  });

  it("tells a part that is blank from one that isn't there", () => {
    const blank = readSheet(changed({ 4: ["Objective"], 20: [], 21: [] }), words);
    expect(parts(blank)).toMatchObject({
      objective: { cell: "B4", value: null },
      conclusion: { cell: "A20", value: null },
    });
    const gone = readSheet(
      sheet().filter((row) => row[0] !== "Objective"),
      words,
    );
    expect(parts(gone).objective).toBeNull();
    expect(gone).toMatchObject({ not_found: ["reference", "objective"] });
  });

  it("reads the sign-off by its form, in either order", () => {
    const { preparer } = parts(
      readSheet(changed({ 5: ["Prepared by", "08.01.2027", "LF"] }), words),
    );
    expect(preparer).toMatchObject({ initials: { cell: "C5" }, date: { cell: "B5" } });
  });

  it("keeps the firm's own parts and columns by the names it gave them", () => {
    const own = wordsWith({
      others: { parts: { sample: "Sample size" }, signoffs: {}, columns: { note: "Note" } },
    });
    const cells = changed({ 7: ["Sample size", 2], 8: [...(sheet()[7] ?? []), "Note"] });
    cells[8]?.push("Seen");
    const { others, lines } = parts(readSheet(cells, own));
    expect(others).toEqual({ sample: { label: "A7", cell: "B7", value: 2 } });
    expect(lines[0]?.others).toEqual({ note: { cell: "G9", value: "Seen" } });
  });
});

describe("asking", () => {
  it.each<[string, SheetCell[][], string[], string, string[]]>([
    [
      "a label at two places",
      insert(7, ["Client", "Other"]),
      ["client"],
      "several_labels",
      ["A1", "A8"],
    ],
    [
      "a label beside a label",
      changed({ 3: ["Title", "Reviewed by"], 6: [] }),
      ["title", "reviewer"],
      "label_or_value",
      ["B3"],
    ],
    [
      "a value that isn't beside its label",
      changed({ 1: ["Client", null, "Tidewater"] }),
      ["client"],
      "unclear_value",
      ["C1"],
    ],
    [
      "two values beside a label",
      changed({ 2: ["Period end", "01.01.2026", "31.12.2026"] }),
      ["period_end"],
      "unclear_value",
      ["B2", "C2"],
    ],
    [
      "a text that goes on under the value",
      insert(4, [null, "And that it is complete."]),
      ["objective"],
      "unclear_value",
      ["B4", "B5"],
    ],
    [
      "a note under a blank part",
      [...changed({ 4: ["Objective"] }).slice(0, 4), ["See memo"], ...sheet().slice(4)],
      ["objective"],
      "unclear_value",
      ["A5"],
    ],
    [
      "a text below in another column",
      changed({ 20: [null, "Cash exists."], 21: [] }),
      ["conclusion"],
      "unclear_value",
      ["B20"],
    ],
    ["a gap in the conclusion", insert(20, []), ["conclusion"], "unclear_value", ["A20", "A22"]],
    [
      "a gap in the legend",
      insert(16, []),
      ["legend"],
      "unclear_value",
      ["A16", "B16", "A18", "B18"],
    ],
    [
      "initials and date in one cell",
      changed({ 5: ["Prepared by", "LF 08.01.2027"] }),
      ["preparer"],
      "unclear_value",
      ["B5"],
    ],
    [
      "two names in a sign-off",
      changed({ 5: ["Prepared by", "LF", "CM"] }),
      ["preparer"],
      "unclear_value",
      ["B5", "C5"],
    ],
    [
      "two amounts for the ledger",
      changed({ 12: ["Per ledger", "B-1", 105, 95] }),
      ["trial_balance"],
      "unclear_value",
      ["C12", "D12"],
    ],
    [
      "no word for the total",
      changed({ 11: ["Sum", null, 105, 95, 10] }),
      ["totals", "lines"],
      "no_total",
      ["A9", "A10", "A11"],
    ],
    [
      "a second total",
      insert(9, ["Total", null, 100, 90, 10]),
      ["totals", "lines"],
      "several_labels",
      ["A10", "A12"],
    ],
    [
      "a sum among the lines",
      insert(9, ["Subtotal", null, 100, 90, 10]),
      ["lines", "totals"],
      "line_or_sum",
      ["A10"],
    ],
    [
      "a line that is called like a part",
      changed({ 10: ["Legend", null, 5, 5, 0] }),
      ["legend", "lines"],
      "several_labels",
      ["A10", "A15"],
    ],
    [
      "words where a number should be",
      changed({ 10: ["Petty cash", null, "about 5", 5, 0] }),
      ["per_client"],
      "not_a_number",
      ["C10"],
    ],
    [
      "a second header row",
      insert(13, [], ["Item", "Source"]),
      ["table"],
      "several_labels",
      ["A8", "A15"],
    ],
  ])("about %s", (_, cells, about, why, places) => {
    expect(asked(readSheet(cells, words))).toEqual([{ about, why, cells: places }]);
  });

  it("which column is missing, and never by what stands in it", () => {
    const cells = changed({ 8: ["Item", "Source", "Amount", "Amount", "Difference", "Tick"] });
    const answer = readSheet(cells, words);
    expect(asked(answer)).toEqual([
      { about: ["per_client", "per_audit"], why: "unknown_column", cells: ["C8", "D8"] },
    ]);
    // What is certain is there, and nothing of what is open.
    expect(answer).toMatchObject({
      workpaper: { client: { cell: "B1" }, lines: [{ row: 9 }, {}] },
    });
    expect(JSON.stringify(answer.answer === "ask" && answer.workpaper)).not.toMatch(/per_/);
  });

  it("about values beside a blank column, as under a header of two merged cells", () => {
    const cells = changed({
      8: ["Item", "Source", "Per client", null, "Per audit", "Difference", "Tick"],
      9: ["Current account", "C-2", null, 100, 90, 10, "✓"],
      10: ["Petty cash", null, null, 5, 5, 0],
      11: ["Total", null, null, 105, 95, 10, "^"],
      12: ["Per ledger", "B-1", null, null, 95, null, "T"],
      13: ["Unreconciled", null, null, null, 0],
    });
    expect(asked(readSheet(cells, words))).toEqual([
      { about: ["per_client"], why: "unclear_value", cells: ["D9", "D10"] },
    ]);
  });

  it("nothing about a column nobody needs, and says that it isn't used", () => {
    const cells = sheet();
    cells[7]?.push("Last year");
    cells[8]?.push(80);
    expect(readSheet(cells, words)).toMatchObject({
      answer: "read",
      unused: [
        { cell: "G8", value: "Last year" },
        { cell: "G9", value: 80 },
      ],
    });
  });

  it("for the firm's settings until it has them, and keeps the cells", () => {
    const { difference_is: _, dates: __, ...rest } = WORDS;
    const answer = readSheet(sheet(), SheetWordsSchema.parse(rest));
    expect(asked(answer)).toMatchObject([{ why: "date_order" }, { why: "difference_sign" }]);
    expect(answer).toMatchObject({
      questions: [{ candidates: [{ cell: "C5" }] }, {}],
      workpaper: { preparer: { date: { value: "08.01.2027", means: null } } },
    });
  });
});

describe("dates", () => {
  const meaning = (value: SheetCell, dates?: string) => {
    const answer = readSheet(
      changed({ 2: ["Period end", value], 5: ["Prepared by"] }),
      wordsWith({ dates }),
    );
    return answer.answer === "read" ? answer.workpaper.period_end : asked(answer);
  };
  it("mean what the firm's order says", () => {
    expect(meaning("01/08/2027", "month/day/year")).toMatchObject({ means: "2027-01-08" });
    expect(meaning("01/08/2027", "day/month/year")).toMatchObject({ means: "2027-08-01" });
  });
  it("ask when one can't be read in that order, but can in the other", () => {
    expect(meaning("01/28/2027", "day/month/year")).toEqual([
      { about: ["period_end"], why: "date_order", cells: ["B2"] },
    ]);
  });
  it("need no order when there is only one reading", () => {
    expect(meaning("31.12.2026")).toMatchObject({ means: "2026-12-31" });
    expect(meaning("2027-01-08")).toMatchObject({ means: "2027-01-08" });
  });
  it("of Excel are certain, and are shown as the firm writes them", () => {
    const real = { date: "2027-01-08" };
    expect(meaning(real, "month/day/year")).toMatchObject({
      value: "01/08/2027",
      means: "2027-01-08",
    });
    expect(meaning(real)).toMatchObject({ value: "2027-01-08", means: "2027-01-08" });
  });
  it("stay as they are when they can't be understood", () => {
    expect(meaning("year end", "day.month.year")).toMatchObject({ value: "year end", means: null });
    expect(meaning("31.02.2027", "day.month.year")).toMatchObject({ means: null });
  });
});

describe("refusing", () => {
  it.each<[string, SheetCell[][], string]>([
    ["an empty sheet", [], "no_table"],
    ["empty rows", [[], [null], [""]], "no_table"],
    ["a sheet without a table", sheet().slice(0, 7), "no_table"],
    ["a table without amounts", [["Item", "Source"], ["Cash", "C-2"], ["Total"]], "no_amounts"],
    ["a table without lines", sheet().filter((_, i) => i !== 8 && i !== 9), "no_lines"],
  ])("%s", (_, cells, why) => {
    expect(readSheet(cells, words)).toEqual({ answer: "refused", why });
  });
});

describe("odd input ends quickly and never throws", () => {
  const many = 20_000;
  const long = "Client ".repeat(150_000);
  const odd: [string, () => SheetCell[][]][] = [
    [
      "thousands of lines",
      () => insert(9, ...Array.from({ length: many }, () => ["Item 1", "C", 1, 1, 0])),
    ],
    [
      "thousands of labels",
      () => insert(7, ...Array.from({ length: many }, () => ["Client", "Client"])),
    ],
    ["thousands of headers", () => Array.from({ length: many }, () => sheet()[7] ?? [])],
    [
      "thousands of totals",
      () => insert(10, ...Array.from({ length: many }, () => ["Total", null, 1])),
    ],
    ["thousands of empty rows", () => insert(19, ...Array.from({ length: many }, () => []))],
    [
      "thousands of columns",
      () => changed({ 8: [...(sheet()[7] ?? []), ...Array(many).fill("Per client")] }),
    ],
    [
      "very long texts",
      () => changed({ 1: ["Client", long], 9: [long, long, long, long], 20: [long] }),
    ],
    ["numbers instead of texts", () => sheet().map((row) => row.map((_, i) => i))],
    [
      "numbers beside the labels",
      () => sheet().map((row, i) => (i === 7 ? row : [row[0] ?? null, 7, 8])),
    ],
    [
      "dates everywhere",
      () =>
        sheet().map((row, i) =>
          i === 7 ? row : [row[0] ?? null, { date: "2027-01-08" }, { date: "x" }],
        ),
    ],
    [
      "rows and cells that aren't there",
      () => {
        const cells = sheet();
        delete cells[3];
        cells[5] = Array(9);
        return cells;
      },
    ],
    [
      "not a number",
      () => changed({ 9: ["Cash", "C-2", Number.NaN, Number.POSITIVE_INFINITY, 0] }),
    ],
  ];
  it.each(odd)("%s", (_, cells) => {
    const input = cells();
    const start = Date.now();
    expect(readSheet(input, words).answer).toMatch(/read|ask|refused/);
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  it("numbers where text is expected stay numbers", () => {
    const { title, lines } = parts(
      readSheet(changed({ 3: ["Title", 2100.1], 9: [4711, 12, 1, 1, 0] }), words),
    );
    expect(title?.value).toBe(2100.1);
    expect(lines[0]).toMatchObject({ description: { value: 4711 }, source: { value: 12 } });
  });
});

describe("a firm's words", () => {
  const accepts = (change: object) => SheetWordsSchema.safeParse({ ...WORDS, ...change }).success;
  it("hold no positions, and nothing the reader doesn't know", () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ parts: { client: { word: "Client", cell: "B1" } } })).toBe(false);
    expect(accepts({ header_row: 9 })).toBe(false);
    expect(accepts({ parts: { auditor: "Auditor" } })).toBe(false);
  });
  it("stand for one part each", () => {
    expect(accepts({ parts: { client: "Client", title: "client:" } })).toBe(false);
    expect(accepts({ parts: { client: " : " } })).toBe(false);
    const others = { parts: { client: "Customer" }, signoffs: {}, columns: {} };
    expect(accepts({ others })).toBe(false);
    // A column and a part may have the same word: only the header row names columns.
    expect(accepts({ columns: { ...WORDS.columns, per_client: "Client" } })).toBe(true);
  });
});
