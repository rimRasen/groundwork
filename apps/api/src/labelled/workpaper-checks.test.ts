/**
 * Every deterministic workpaper rule on every labelled workpaper (M4.3), read from the
 * .xlsx file: it applies exactly where the labels say so, and finds exactly the labelled
 * problems.
 */
import { type RuleOutcome, runRule, type WorkpaperWork } from "@groundwork/core";
import { beforeAll, describe, expect, it } from "vitest";
import { loadLabelledWorkpapers } from "./format.js";
import { playbook, workpaperWork } from "./work.js";

const labelled = loadLabelledWorkpapers();
const rules = playbook.rules.filter(
  (rule) => rule.applies_to === "workpaper" && rule.check.type === "deterministic",
);

const works = new Map<string, WorkpaperWork>();
beforeAll(async () => {
  for (const item of labelled) works.set(item.id, await workpaperWork(item));
});

it("covers all ten rules", () => {
  expect(rules).toHaveLength(10);
});

describe.each(rules.map((rule) => [rule.id, rule] as const))("%s", (id, rule) => {
  const idsWhere = (test: (outcome: RuleOutcome) => boolean) =>
    labelled.map((w) => w.id).filter((w) => test(runRule(rule, works.get(w) as WorkpaperWork)));

  it("applies where the labels say so", () => {
    expect(idsWhere((outcome) => outcome.kind === "applied")).toEqual(
      labelled.filter((w) => w.labels.opportunities.includes(id)).map((w) => w.id),
    );
  });

  it("finds the labelled problems and no others", () => {
    const expected = labelled
      .filter((w) => w.labels.violations.some((v) => v.rule === id))
      .map((w) => w.id);
    expect(expected.length).toBeGreaterThan(0);
    expect(idsWhere((o) => o.kind === "applied" && o.problems.length > 0)).toEqual(expected);
  });

  it("counts the lines of a rule about every line, and only then", () => {
    for (const [name, work] of works) {
      const outcome = runRule(rule, work);
      if (outcome.kind !== "applied") continue;
      const perLine = rule.applies_when.scope === "each_line";
      expect(outcome.lines, name).toEqual(
        perLine ? { total: work.content.lines.length, failed: outcome.problems.length } : undefined,
      );
    }
  });
});
