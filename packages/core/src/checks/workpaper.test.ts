/** The workpaper checks on one small clean sheet, changed one thing at a time. */
import { describe, expect, it } from "vitest";
import type { CheckFunction } from "../playbook/index.js";
import type { WorkpaperContent } from "../work/workpaper.js";
import { holds } from "./conditions.js";
import type { WorkpaperContext, WorkpaperWork } from "./types.js";
import { workpaperChecks } from "./workpaper.js";

const clean = (): WorkpaperContent => ({
  header: {
    client: "TWB",
    period_end: "31.12.2026",
    reference: "C-1",
    title: "Cash",
    objective: "To confirm cash.",
  },
  signoff: {
    preparer: { initials: "LF", date: "08.01.2027" },
    reviewer: { initials: "", date: "" },
  },
  lines: [
    {
      row: 10,
      description: "Account 1",
      source: "C-2",
      per_client: 100,
      per_audit: 90,
      difference: 10,
      tick: "✓",
    },
    {
      row: 11,
      description: "Account 2",
      source: "Bank stmt",
      per_client: 0.1,
      per_audit: 0.2,
      difference: -0.1,
      tick: "",
    },
  ],
  totals: { row: 12, per_client: 100.1, per_audit: 90.2, difference: 9.9, tick: "^" },
  trial_balance: { row: 13, reference: "B-1", amount: 90.2, tick: "" },
  unreconciled: { row: 14, amount: 0 },
  legend: [
    { row: 17, symbol: "✓", meaning: "Agreed" },
    { row: 18, symbol: "^", meaning: "Footed" },
  ],
  conclusion: { row: 21, text: "Cash exists and is complete." },
});
function workOf(
  change: (sheet: WorkpaperContent) => void = () => {},
  context: Partial<WorkpaperContext> = {},
): WorkpaperWork {
  const content = clean();
  change(content);
  return {
    type: "workpaper",
    content,
    context: { engagementIndex: ["B-1", "C-1", "C-2"], staffInitials: ["LF", "TR"], ...context },
  };
}
/** The cells each problem points at. */
function run(
  name: CheckFunction,
  params: Record<string, unknown>,
  change?: (sheet: WorkpaperContent) => void,
) {
  const problems = workpaperChecks[name]?.(workOf(change), params, "wp.lines");
  return problems?.map(({ span }) => (span && "cells" in span ? span.cells.join(" ") : "none"));
}

const PARAMS: Partial<Record<CheckFunction, Record<string, unknown>>> = {
  header_complete: { fields: ["client", "period_end", "reference", "title", "objective"] },
  lines_have_source: { column: "B" },
  cross_references_exist: { ref_pattern: "\\b[A-F]-\\d\\b", index: "engagement_index" },
  preparer_signed: { initials_from: "firm_staff" },
  reviewer_signoff_valid: { preparer_may_not_fill: true },
  tick_marks_in_legend: { column: "F" },
  totals_foot: { columns: ["C", "D", "E"], tolerance: 0.5 },
  lines_cross_foot: { client: "C", audit: "D", difference: "E", tolerance: 0.5 },
  agrees_to_trial_balance: { total_column: "D", tolerance: 0.5 },
  conclusion_present: { min_words: 5 },
};
type Case = [CheckFunction, string, (sheet: WorkpaperContent) => void, string[]];
const first = (sheet: WorkpaperContent) => sheet.lines[0] as WorkpaperContent["lines"][number];

describe("workpaper checks", () => {
  it.each(Object.entries(PARAMS))("%s finds nothing on a clean sheet", (name, params) => {
    expect(run(name as CheckFunction, params)).toEqual([]);
  });

  it.each<Case>([
    [
      "header_complete",
      "two blank fields",
      (s) => Object.assign(s.header, { client: "", title: " " }),
      ["B1", "B4"],
    ],
    [
      "lines_have_source",
      "a line without a source",
      (s) => Object.assign(first(s), { source: "" }),
      ["B10"],
    ],
    [
      "cross_references_exist",
      "a missing workpaper",
      (s) => Object.assign(first(s), { source: "C-2, E-9" }),
      ["B10"],
    ],
    ["preparer_signed", "no date", (s) => Object.assign(s.signoff.preparer, { date: "" }), ["C6"]],
    [
      "preparer_signed",
      "a stranger's initials",
      (s) => Object.assign(s.signoff.preparer, { initials: "XX" }),
      ["B6"],
    ],
    [
      "preparer_signed",
      "nothing at all",
      (s) => Object.assign(s.signoff.preparer, { initials: "", date: "" }),
      ["B6 C6"],
    ],
    [
      "reviewer_signoff_valid",
      "a valid review",
      (s) => Object.assign(s.signoff.reviewer, { initials: "TR", date: "9/1/2027" }),
      [],
    ],
    [
      "reviewer_signoff_valid",
      "the preparer as reviewer",
      (s) => Object.assign(s.signoff.reviewer, { initials: "l.f.", date: "09.01.2027" }),
      ["B7"],
    ],
    [
      "reviewer_signoff_valid",
      "a review before the preparation",
      (s) => Object.assign(s.signoff.reviewer, { initials: "TR", date: "07.01.2027" }),
      ["C7"],
    ],
    [
      "reviewer_signoff_valid",
      "a reviewer without a date",
      (s) => Object.assign(s.signoff.reviewer, { initials: "TR" }),
      ["C7"],
    ],
    [
      "reviewer_signoff_valid",
      "a review date without initials",
      (s) => Object.assign(s.signoff.reviewer, { date: "09.01.2027" }),
      ["B7"],
    ],
    [
      "tick_marks_in_legend",
      "a similar but different symbol",
      (s) => Object.assign(first(s), { tick: "√" }),
      ["F10"],
    ],
    [
      "tick_marks_in_legend",
      "two known marks in one cell",
      (s) => Object.assign(first(s), { tick: "✓^" }),
      [],
    ],
    [
      "tick_marks_in_legend",
      "one unknown mark of two",
      (s) => Object.assign(first(s), { tick: "✓ #" }),
      ["F10"],
    ],
    [
      "tick_marks_in_legend",
      "an unknown mark on the total",
      (s) => Object.assign(s.totals, { tick: "Z" }),
      ["F12"],
    ],
    [
      "totals_foot",
      "a total that is off",
      (s) => Object.assign(s.totals, { per_client: 101 }),
      ["C12"],
    ],
    [
      "totals_foot",
      "a missing total",
      (s) => Object.assign(s.totals, { per_audit: null }),
      ["D12"],
    ],
    [
      "lines_cross_foot",
      "the wrong sign",
      (s) => Object.assign(first(s), { difference: -10 }),
      ["E10"],
    ],
    [
      "lines_cross_foot",
      "a line left empty",
      (s) => Object.assign(first(s), { per_client: null, per_audit: null, difference: null }),
      [],
    ],
    [
      "agrees_to_trial_balance",
      "a hidden difference",
      (s) => Object.assign(s.trial_balance, { amount: 95 }),
      ["D12 D13"],
    ],
    [
      "agrees_to_trial_balance",
      "a difference that is shown",
      (s) => {
        s.trial_balance.amount = 95.2;
        s.unreconciled.amount = 5;
      },
      [],
    ],
    [
      "agrees_to_trial_balance",
      "the wrong difference shown",
      (s) => {
        s.trial_balance.amount = 95.2;
        s.unreconciled.amount = 50;
      },
      ["D12 D13"],
    ],
    [
      "agrees_to_trial_balance",
      "no trial balance amount",
      (s) => Object.assign(s.trial_balance, { amount: null }),
      ["D13"],
    ],
    [
      "conclusion_present",
      "no conclusion",
      (s) => Object.assign(s.conclusion, { text: "" }),
      ["A21"],
    ],
    [
      "conclusion_present",
      "one word",
      (s) => Object.assign(s.conclusion, { text: "Done." }),
      ["A21"],
    ],
  ])("%s: %s", (name, _, change, cells) => {
    expect(run(name, PARAMS[name] ?? {}, change)).toEqual(cells);
  });
});

describe("workpaper conditions", () => {
  it("can't judge references without an engagement index", () => {
    expect(holds("has_workpaper_references", workOf())).toBe(true);
    expect(holds("has_workpaper_references", workOf(undefined, { engagementIndex: [] }))).toBe(
      undefined,
    );
  });

  it("sees exceptions, tick marks, legend entries and conclusions", () => {
    const quiet = (sheet: WorkpaperContent) => {
      for (const line of sheet.lines) Object.assign(line, { difference: 0, tick: "" });
      Object.assign(sheet.totals, { difference: 0, tick: "" });
      Object.assign(sheet, { legend: [], conclusion: { row: 21, text: "" } });
    };
    const conditions = [
      "has_exceptions",
      "has_tick_marks",
      "has_legend_entries",
      "has_conclusion",
    ] as const;
    expect(conditions.map((c) => holds(c, workOf()))).toEqual([true, true, true, true]);
    expect(conditions.map((c) => holds(c, workOf(quiet)))).toEqual([false, false, false, false]);
    const marked = workOf((sheet) => {
      quiet(sheet);
      first(sheet).tick = "X";
    });
    expect(holds("has_exceptions", marked)).toBe(true);
  });

  it("never holds for the other kind of work", () => {
    expect(holds("recipient_is_client", workOf())).toBe(false);
  });
});
