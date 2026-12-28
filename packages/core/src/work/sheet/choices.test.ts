/** A person's answers to the reader's questions (M17.5). */
import { describe, expect, it } from "vitest";
import type { SheetChoice } from "./choices.js";
import type { SheetCell } from "./grid.js";
import { readSheetWith } from "./read-sheet.js";
import { OUR_SETTINGS } from "./settings.js";

const { words } = OUR_SETTINGS;
const sheet = (): SheetCell[][] => [
  ["Client", "Tidewater"],
  ["Conclusion", "Cash is right."],
  ["Prepared by", "LF", "08.01.2027"],
  [],
  ["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"],
  ["Bank", "C-2", 100, 90, 10, "a"],
  ["Till", "C-3", 5, 5, 0, "a"],
  ["Total", null, 105, 95, 10],
];
const changed = (change: (cells: SheetCell[][]) => void) => {
  const cells = sheet();
  change(cells);
  return cells;
};
const put = (row: number, column: number, value: SheetCell) => (cells: SheetCell[][]) => {
  const at = cells[row - 1];
  if (at) at[column - 1] = value;
};
const read = (cells: SheetCell[][], ...choices: SheetChoice[]) =>
  readSheetWith(cells, words, choices);
const asked = (cells: SheetCell[][], ...choices: SheetChoice[]) => {
  const { answer } = read(cells, ...choices);
  if (answer.answer !== "ask") return answer.answer;
  return answer.questions.flatMap(({ asks }) => asks.map((one) => `${one.wants} ${one.about}`));
};
const partsOf = (cells: SheetCell[][], ...choices: SheetChoice[]) => {
  const { answer, left } = read(cells, ...choices);
  expect(left).toEqual([]);
  if (answer.answer !== "read") throw new Error(JSON.stringify(answer));
  return answer.workpaper;
};

describe("an answer goes back into the reader", () => {
  it("when two columns have the same header", () => {
    const cells = changed((all) => {
      put(5, 3, "Amount")(all);
      put(5, 4, "Amount")(all);
    });
    expect(asked(cells)).toEqual(["column per_client", "column per_audit"]);
    const swapped = partsOf(
      cells,
      { about: "per_audit", wants: "column", cells: ["C5"] },
      { about: "per_client", wants: "column", cells: ["D5"] },
    );
    expect(swapped.table?.columns).toMatchObject({ per_client: "D", per_audit: "C" });
    expect(swapped.lines[0]).toMatchObject({ per_client: { cell: "D6", value: 90 } });
  });

  it("when nobody knows the header row, one question after the other", () => {
    const names = ["What", "Where from", "Books", "Us", "Gap", "Mark"];
    const cells = changed((all) => {
      for (const [i, name] of names.entries()) put(5, i + 1, name)(all);
    });
    expect(asked(cells)).toEqual(["header_row table"]);
    const header: SheetChoice = { about: "table", wants: "header_row", cells: ["A5"] };
    const columns = ["description", "source", "per_client", "per_audit", "difference"].map(
      (about, i): SheetChoice => ({ about, wants: "column", cells: [`${"ABCDE"[i]}5`] }),
    );
    expect(asked(cells, header)).toContain("column description");
    const noTick: SheetChoice = { about: "tick", wants: "column", absent: true };
    const parts = partsOf(cells, ...columns, noTick, header);
    expect(parts.lines).toHaveLength(2);
    expect(parts.table?.columns).not.toHaveProperty("tick");
    expect(parts.totals).toMatchObject({ row: 8, difference: { value: 10 } });
  });

  it("when the total has another word", () => {
    const cells = changed(put(8, 1, "All in all"));
    expect(asked(cells)).toEqual(["total totals"]);
    const parts = partsOf(cells, { about: "totals", wants: "total", cells: ["A8"] });
    expect([parts.lines.length, parts.totals?.row]).toEqual([2, 8]);
  });

  it("when a row could be a line or a sum", () => {
    const cells = changed(put(7, 1, "Total till"));
    expect(asked(cells)).toEqual(["lines lines"]);
    const lines = (names: string[]) =>
      partsOf(cells, { about: "lines", wants: "lines", cells: names }).lines.map(({ row }) => row);
    expect([lines(["A7"]), lines([])]).toEqual([[6, 7], [6]]);
  });

  it("when a part's word stands twice, or beside another word", () => {
    const twice = changed(put(4, 1, "Client"));
    expect(asked(twice)).toEqual(["label client"]);
    const parts = partsOf(twice, { about: "client", wants: "label", cells: ["A1"] });
    expect(parts.client).toMatchObject({ cell: "B1", value: "Tidewater" });

    const beside = changed(put(1, 2, "Title"));
    expect(asked(beside)).toEqual(["value client"]);
    const value = partsOf(beside, { about: "client", wants: "value", cells: ["B1"] });
    expect([value.client?.value, value.title]).toEqual(["Title", null]);
    const blank = partsOf(beside, { about: "client", wants: "value", cells: [] });
    expect(blank.client).toMatchObject({ value: null });
    expect(blank.title).toMatchObject({ label: "B1" });
  });

  it("when it isn't clear where a value or a sign-off is", () => {
    const cells = changed((all) => {
      put(2, 2, null)(all);
      put(2, 3, "Cash is right.")(all);
      put(3, 2, null)(all);
      put(3, 4, "LF")(all);
    });
    expect(asked(cells)).toEqual(["value conclusion", "value preparer"]);
    const conclusion: SheetChoice = { about: "conclusion", wants: "value", cells: ["C2"] };
    const signed = (cellsOf: (string | null)[]) =>
      partsOf(cells, conclusion, { about: "preparer", wants: "value", cells: cellsOf }).preparer;
    expect(signed(["D3", "C3"])).toMatchObject({
      initials: { cell: "D3", value: "LF" },
      date: { cell: "C3", means: "2027-01-08" },
    });
    expect(signed([null, "C3"])).toMatchObject({ initials: { cell: "B3", value: null } });
  });

  it("when only the firm could know a setting", () => {
    const { difference_is, dates, ...unset } = words;
    const choices: SheetChoice[] = [
      { about: "dates", wants: "setting", option: "month/day/year" },
      { about: "difference_is", wants: "setting", option: "per_audit - per_client" },
    ];
    const { answer, settings } = readSheetWith(sheet(), unset, choices);
    expect(answer).toMatchObject({
      workpaper: { preparer: { date: { means: "2027-08-01" } } },
    });
    expect(settings).toEqual({
      dates: "month/day/year",
      difference_is: "per_audit - per_client",
    });
  });
});

describe("an answer counts only where it was asked for", () => {
  const same = changed((all) => {
    put(5, 3, "Amount")(all);
    put(5, 4, "Amount")(all);
  });
  it.each<[string, SheetCell[][], SheetChoice]>([
    ["about a part that is clear", sheet(), { about: "conclusion", wants: "value", cells: ["B1"] }],
    [
      "with a cell that wasn't offered",
      same,
      { about: "per_client", wants: "column", cells: ["E5"] },
    ],
    ["with two cells for one", same, { about: "per_client", wants: "column", cells: ["C5", "D5"] }],
    ["in another way", same, { about: "per_client", wants: "value", cells: ["C5"] }],
    [
      "with an option nobody offered",
      sheet(),
      { about: "dates", wants: "setting", option: "year" },
    ],
  ])("not %s", (_, cells, choice) => {
    const before = read(cells);
    expect(read(cells, choice)).toEqual({ ...before, left: [choice] });
  });

  it("not for two columns at once", () => {
    const { used, left } = read(
      same,
      { about: "per_client", wants: "column", cells: ["C5"] },
      { about: "per_audit", wants: "column", cells: ["C5"] },
    );
    expect([used.length, left.length]).toEqual([1, 1]);
  });

  it("and words where a number should be can't be answered away", () => {
    const cells = changed(put(6, 3, "about 100"));
    expect(asked(cells)).toEqual(["correction per_client"]);
    const choice: SheetChoice = { about: "per_client", wants: "correction", cells: ["C6"] };
    expect(read(cells, choice).left).toEqual([choice]);
  });
});
