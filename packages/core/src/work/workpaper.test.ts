import { describe, expect, it } from "vitest";
import { type Cell, parseWorkpaper } from "./workpaper.js";

const sheet = (): Cell[][] => [
  ["Client", "Tidewater Bakeries Ltd"],
  ["Period end", "31.12.2026"],
  ["Workpaper ref", "C-1"],
  ["Title", "Cash"],
  ["Objective", "To confirm that cash exists."],
  ["Prepared by", "LF", "08.01.2027"],
  ["Reviewed by"],
  [],
  ["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"],
  ["Current account", "C-2", 100, 90, 10, "✓"],
  [],
  ["Petty cash", null, 5, 5, 0, null],
  ["Total", null, 105, 95, 10, "^"],
  ["Per trial balance", "B-1", null, 95, null, "T"],
  ["Unreconciled difference", null, null, 0],
  [],
  ["Tick mark legend"],
  ["✓", "Agreed"],
  [],
  ["Conclusion"],
  ["Cash exists."],
  ["It is complete."],
];
const issuesOf = (cells: Cell[][]) => {
  const result = parseWorkpaper(cells);
  return result.ok ? [] : result.issues;
};

describe("parseWorkpaper", () => {
  it("reads every section and remembers the rows", () => {
    expect(parseWorkpaper(sheet())).toEqual({
      ok: true,
      workpaper: {
        header: {
          client: "Tidewater Bakeries Ltd",
          period_end: "31.12.2026",
          reference: "C-1",
          title: "Cash",
          objective: "To confirm that cash exists.",
        },
        signoff: {
          preparer: { initials: "LF", date: "08.01.2027" },
          reviewer: { initials: "", date: "" },
        },
        lines: [
          {
            row: 10,
            description: "Current account",
            source: "C-2",
            per_client: 100,
            per_audit: 90,
            difference: 10,
            tick: "✓",
          },
          {
            row: 12,
            description: "Petty cash",
            source: "",
            per_client: 5,
            per_audit: 5,
            difference: 0,
            tick: "",
          },
        ],
        totals: { row: 13, per_client: 105, per_audit: 95, difference: 10, tick: "^" },
        trial_balance: { row: 14, reference: "B-1", amount: 95, tick: "T" },
        unreconciled: { row: 15, amount: 0 },
        legend: [{ row: 18, symbol: "✓", meaning: "Agreed" }],
        conclusion: { row: 21, text: "Cash exists.\nIt is complete." },
      },
    });
  });

  it("accepts work that isn't finished: that is for the checker to find", () => {
    const cells = sheet().slice(0, 20);
    cells[0] = ["Client"];
    cells[9] = ["Current account"];
    cells[17] = [];
    const result = parseWorkpaper(cells);
    expect(result.ok && result.workpaper).toMatchObject({
      header: { client: "" },
      lines: [{ row: 10, source: "", per_client: null }, { row: 12 }],
      legend: [],
      conclusion: { row: 21, text: "" },
    });
  });

  it("names every cell that doesn't follow the template", () => {
    const cells = sheet();
    cells[0] = ["Customer", "Tidewater"];
    cells[8] = ["Description", "Source ref", "Client", "Per audit", "Difference", "Tick"];
    cells[9] = ["Current account", "C-2", "about 100", 90, 10, "✓"];
    expect(issuesOf(cells)).toEqual([
      { cell: "A1", problem: "label_expected", expected: "Client" },
      { cell: "C9", problem: "label_expected", expected: "Per client" },
      { cell: "C10", problem: "number_expected" },
    ]);
  });

  it("names a section that is missing", () => {
    const without = (label: string) => sheet().filter((row) => row[0] !== label);
    expect(issuesOf(without("Total"))).toEqual([{ problem: "section_missing", expected: "Total" }]);
    expect(issuesOf(without("Conclusion"))).toEqual([
      { problem: "section_missing", expected: "Conclusion" },
    ]);
    expect(issuesOf([])[0]).toEqual({ cell: "A1", problem: "label_expected", expected: "Client" });
  });

  it("wants at least one line", () => {
    const cells = sheet().filter((_, i) => i !== 9 && i !== 11);
    expect(issuesOf(cells)).toEqual([{ cell: "A10", problem: "no_lines" }]);
  });
});
