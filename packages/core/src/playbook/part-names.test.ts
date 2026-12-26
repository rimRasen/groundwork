import { describe, expect, it } from "vitest";
import { CHECK_PARAMS } from "./params.js";
import { withPartNames } from "./part-names.js";
import type { Rule } from "./schema.js";
import type { CheckFunction } from "./vocabulary.js";

const translated = (name: CheckFunction, params: Record<string, unknown>) => {
  const { check } = withPartNames<Pick<Rule, "check">>({
    check: { type: "deterministic", function: name, params },
  });
  return check?.type === "deterministic" ? check.params : undefined;
};

describe("settings that named our columns", () => {
  it.each<[CheckFunction, Record<string, unknown>, Record<string, unknown>]>([
    [
      "totals_foot",
      { columns: ["C", "D", "E"], tolerance: 0.5 },
      { amounts: ["per_client", "per_audit", "difference"], tolerance: 0.5 },
    ],
    [
      "agrees_to_trial_balance",
      { total_column: "C", tolerance: 1 },
      { total: "per_client", tolerance: 1 },
    ],
    ["agrees_to_trial_balance", { tolerance: 1 }, { tolerance: 1 }],
    ["lines_have_source", { column: "B" }, {}],
    ["tick_marks_in_legend", { column: "F" }, {}],
    [
      "lines_cross_foot",
      { client: "C", audit: "D", difference: "E", tolerance: 2 },
      { tolerance: 2 },
    ],
  ])("%s %j", (name, old, now) => {
    expect(translated(name, old)).toEqual(now);
    expect(CHECK_PARAMS[name].safeParse(now).success).toBe(true);
    // Reading a rule twice changes nothing more.
    expect(translated(name, now)).toEqual(now);
  });

  it("leaves wrong settings wrong, so that they are still refused", () => {
    const refused = (name: CheckFunction, params: Record<string, unknown>) =>
      !CHECK_PARAMS[name].safeParse(translated(name, params)).success;
    expect(refused("agrees_to_trial_balance", { total_column: "E" })).toBe(true);
    expect(refused("agrees_to_trial_balance", { total_column: "C", total: "per_audit" })).toBe(
      true,
    );
    expect(refused("totals_foot", { columns: ["B"], tolerance: 0 })).toBe(true);
    expect(refused("totals_foot", { columns: "C", tolerance: 0 })).toBe(true);
    expect(refused("lines_have_source", { column: "C" })).toBe(true);
  });

  it("reads an incomplete rule without failing", () => {
    expect(withPartNames({})).toEqual({});
  });

  it("doesn't touch rules that a model judges, or other checks", () => {
    const judged = {
      check: { type: "ai_judged", criterion: "x", hints: { column: "B" } },
    } as const;
    expect(withPartNames(judged)).toBe(judged);
    expect(translated("conclusion_present", { min_words: 5 })).toEqual({ min_words: 5 });
  });
});
