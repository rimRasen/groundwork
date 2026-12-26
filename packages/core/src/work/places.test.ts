import { describe, expect, it } from "vitest";
import { ruleApplies, runRule, type WorkpaperContext } from "../checks/index.js";
import type { Rule } from "../playbook/index.js";
import { placesOf } from "./places.js";
import type { SheetCell } from "./sheet/grid.js";
import { readSheetWith } from "./sheet/read-sheet.js";
import { OUR_SETTINGS } from "./sheet/settings.js";
import type { SheetWords } from "./sheet/words.js";
import { looksLikeOurs, storedSheet } from "./stored-sheet.js";
import { parseWorkpaper, type WorkpaperContent } from "./workpaper.js";

const template = (): (string | number | null)[][] => [
  ["Client", "Tidewater"],
  ["Period end", "31.12.2026"],
  ["Workpaper ref", "C-1"],
  ["Title", "Cash"],
  ["Objective", "Agree the balances to the bank."],
  ["Prepared by", "LF", "08.01.2027"],
  ["Reviewed by", null, null],
  [],
  ["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"],
  ["Bank", "C-2", 100, 90, 10, "a"],
  ["Till", null, 5, 5, 0, "a"],
  ["Total", null, 105, 95, 10],
  ["Per trial balance", "TB", null, 95, null, "b"],
  ["Unreconciled difference", null, null, 0],
  [],
  ["Tick mark legend"],
  ["a", "Agreed"],
  ["Conclusion"],
  ["Cash is right."],
];
const store = (cells: SheetCell[][], words: SheetWords = OUR_SETTINGS.words) => {
  const reading = readSheetWith(cells, words, []);
  if (reading.answer.answer !== "read") throw new Error(JSON.stringify(reading.answer));
  return storedSheet(cells, reading, "WP") as WorkpaperContent;
};
/** The conclusion on top, the audit's amount first, and neither an objective nor a legend. */
const other = (): SheetCell[][] => [
  ["Conclusion", "Cash is right."],
  ["Client", "Tidewater"],
  ["Prepared by", "LF", { date: "2027-01-08" }],
  ["Tick", "Description", "Source ref", "Per audit", "Per client", "Difference"],
  ["a", "Bank", null, 90, 100, 10],
  [null, "Total", null, 90, 100, 10],
  [null, "Per trial balance"],
];

describe("a sheet as it is stored", () => {
  it("is the same as ever in our template, and says nothing about cells", () => {
    const parsed = parseWorkpaper(template());
    expect(parsed.ok && store(template())).toEqual(parsed.ok && parsed.workpaper);
  });

  it("says where everything is as soon as one thing is somewhere else", () => {
    const moved = [["Cash workpaper"], ...template()];
    const content = store(moved);
    expect([content.layout?.header_row, looksLikeOurs(content)]).toEqual([10, false]);
    expect(placesOf(content).cell("client")).toBe("B2");
    // Only the order of the dates is another one: our page can still draw it.
    const american = store(template().with(1, ["Period end", "12/31/2026"]), {
      ...OUR_SETTINGS.words,
      dates: "month/day/year",
    });
    expect(american.layout?.days).toMatchObject({ preparer: "2027-08-01" });
    expect(looksLikeOurs(american)).toBe(true);
  });

  it("knows what isn't there, and the cell of what is blank", () => {
    const content = store(other());
    const { has, cell, at } = placesOf(content);
    expect((["objective", "legend", "client", "source"] as const).map(has)).toEqual([
      ...[false, false, true, true],
    ]);
    expect([cell("lines.per_audit", 5), cell("totals.per_client")]).toEqual(["D5", "E6"]);
    expect(at.get("C5")).toMatchObject({ part: "lines.source", row: 5, value: "" });
    expect(cell("trial_balance.per_client")).toBe("E7");
    expect(content.signoff.preparer.date).toBe("08.01.2027");
  });
});

describe("rules about parts that aren't there", () => {
  const rule = (check: Rule["check"], location: Rule["location"]): Rule => ({
    ...{ id: "WP-X-01", title: "Rule", statement: "A rule for a test.", skill: "wp.x" },
    ...{ severity: "minor", source: { document: "D", section: "1" }, applies_to: "workpaper" },
    ...{ applies_when: { scope: "item", when: [] } },
    ...{ check, location, examples: { good: "good", bad: "bad" }, enabled: true },
  });
  const byCode = (name: string, params = {}) =>
    ({ type: "deterministic", function: name, params }) as Rule["check"];
  const judged: Rule["check"] = {
    ...{ type: "ai_judged", criterion: "The conclusion answers the objective.", hints: {} },
  };
  const run = (one: Rule, firm?: WorkpaperContext["firm"]) =>
    runRule(one, {
      ...{ type: "workpaper", content: store(other()) },
      context: { engagementIndex: [], staffInitials: ["LF"], ...(firm ? { firm } : {}) },
    });
  const legend = rule(byCode("tick_marks_in_legend"), "wp.legend");
  const header = rule(byCode("header_complete", { fields: ["client", "objective"] }), "wp.header");

  it("have one finding without a cell if the firm always wants the part", () => {
    const missing = { kind: "applied", problems: [{ location: "wp.legend" }] };
    expect(run(legend)).toEqual(missing);
    expect(run(legend, { required: ["legend"], marks: null })).toEqual(missing);
    expect(run(header, { required: ["objective"], marks: null })).toMatchObject({
      problems: [{ location: "wp.header" }],
    });
  });

  it("don't apply otherwise, and still look at the parts that are there", () => {
    const firm = { required: [], marks: null };
    expect(run(legend, firm)).toEqual({ kind: "not_applicable" });
    expect(run(header, firm)).toEqual({ kind: "applied", problems: [] });
  });

  it("need no legend for marks that the firm knows", () => {
    const marks = { known: [{ symbol: "b", meaning: "Bank" }], exceptions: [] };
    expect(run(legend, { required: [], marks })).toMatchObject({
      problems: [{ quote: "a", span: { cells: ["A5"] } }],
    });
  });

  it("don't apply when what they compare with is missing", () => {
    const work = {
      ...{ type: "workpaper" as const, content: store(other()) },
      context: { engagementIndex: [], staffInitials: [] },
    };
    const agrees = byCode("agrees_to_trial_balance", { total: "per_audit", tolerance: 1 });
    expect(ruleApplies(rule(agrees, "wp.totals"), work)).toBe(true);
    delete work.content.layout?.columns.per_audit;
    expect(ruleApplies(rule(agrees, "wp.totals"), work)).toBe(false);
    // One that the model judges is only about the part it points at.
    expect(ruleApplies(rule(judged, "wp.conclusion"), work)).toBe(true);
    expect(ruleApplies(rule(judged, "wp.header.objective"), work)).toBe(false);
  });
});
