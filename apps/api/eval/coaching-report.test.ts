/** The report's own numbers against juniors whose forgetting is known (M6.8, "Done when"). */
import { describe, expect, it } from "vitest";
import { END, forgettingFirm, SHOWN, WORKED_OUT } from "../simulation/forgetting.js";
import { renderCoachingReport, sayCounts } from "./coaching-report.js";

const known = forgettingFirm("report").map(({ junior, rule, ...history }) => ({
  ...{ ...history, juniorId: junior, ruleId: rule },
}));
const report = renderCoachingReport({ histories: known, now: END, unscored: 0 });

/** The cells of a row, by horizon in the order of the report. */
const rowsOf = (name: string) =>
  report
    .split("\n")
    .filter((line) => line.startsWith(`| ${name} |`))
    .map((line) => line.split("|").map((cell) => cell.trim()));
const rangeIn = (cell = "") => {
  const [, low, high] = cell.match(/\((\d+)%–(\d+)%\)/) ?? [];
  if (!low || !high) throw new Error(`no range in "${cell}"`);
  return [Number(low) / 100, Number(high) / 100] as const;
};
const [REPEATED, ALONE] = [5, 6];

describe("the report", () => {
  it.each([
    ["fixed_after_flag", WORKED_OUT],
    ["fixed_after_question", WORKED_OUT],
    ["revealed", SHOWN],
  ] as const)("finds the known rate at the next opportunity: %s", (name, [soon]) => {
    const [low, high] = rangeIn(rowsOf(name)[0]?.[REPEATED]);
    expect(low).toBeLessThanOrEqual(soon);
    expect(high).toBeGreaterThanOrEqual(soon);
  });

  it("finds the known rates after 2 and 6 weeks, where nothing happened in between", () => {
    for (const horizon of [1, 2] as const) {
      const [low, high] = rangeIn(rowsOf("fixed_after_flag")[horizon]?.[ALONE]);
      expect(low).toBeLessThanOrEqual(WORKED_OUT[horizon]);
      expect(high).toBeGreaterThanOrEqual(WORKED_OUT[horizon]);
    }
  });

  it("has the counts, the juniors and a row for every outcome and rule", () => {
    const [next] = rowsOf("**All**");
    const coached = known.reduce((sum, one) => sum + one.coached.length, 0);
    expect(next?.slice(2, 5)).toEqual([String(coached), expect.any(String), "8"]);
    expect(rowsOf("overridden")).toHaveLength(3);
    expect(rowsOf("rule-3")).toHaveLength(3);
  });

  it("can be about one rule", () => {
    const one = renderCoachingReport({ histories: known, now: END, unscored: 2, rule: "rule-1" });
    expect(one).toContain("# Does the coaching on rule-1 stick?");
    expect(one).toContain("2 coached problem(s) are left out");
    expect(one).not.toContain("| rule-1 |");
  });

  it("says so when there is nothing to report", () => {
    expect(renderCoachingReport({ histories: [], now: END, unscored: 7 })).toBe(
      "No coached problem of a scored rule yet. 7 coached problem(s) are left out, because their rule wasn't scored or the finding was only a question.\n",
    );
  });

  it("never has a rate without its counts and range", () => {
    expect(sayCounts({ opportunities: 0, problems: 0 })).toBe("–");
    expect(sayCounts({ opportunities: 4, problems: 2 })).toBe("2 of 4, too few for a rate");
    expect(sayCounts({ opportunities: 20, problems: 3 })).toBe("3 of 20, 15% (6%–32%)");
  });
});
