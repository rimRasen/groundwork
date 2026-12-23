/**
 * Every deterministic workpaper rule on every labelled workpaper (M4.3), read from the
 * .xlsx file: it applies exactly where the labels say so, and finds exactly the labelled
 * problems.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePlaybookYaml, type RuleOutcome, runRule, type WorkpaperWork } from "@groundwork/core";
import { beforeAll, describe, expect, it } from "vitest";
import { parseRegister } from "../firm/register.js";
import { readWorkpaper } from "../work/excel.js";
import { labelledDir, loadLabelledWorkpapers } from "./format.js";

const firmFile = (name: string) =>
  readFileSync(new URL(`../../../../data/firm/${name}`, import.meta.url), "utf8");
const playbook = parsePlaybookYaml(firmFile("playbook.yaml"));
const register = parseRegister(firmFile("register.yaml"));
const labelled = loadLabelledWorkpapers();
const rules = playbook.rules.filter(
  (rule) => rule.applies_to === "workpaper" && rule.check.type === "deterministic",
);

const works = new Map<string, WorkpaperWork>();
beforeAll(async () => {
  for (const item of labelled) {
    const engagement = register.engagements.find((e) => e.code === item.engagement);
    works.set(item.id, {
      type: "workpaper",
      content: await readWorkpaper(readFileSync(join(labelledDir, "workpapers", item.file))),
      context: {
        engagementIndex: Object.keys(engagement?.workpapers ?? {}),
        staffInitials: Object.keys(register.staff),
      },
    });
  }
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
