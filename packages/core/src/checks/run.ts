/** Runs one rule on one work item (M4.1). Pure: no database, no model. */
import type { Rule } from "../playbook/index.js";
import { holds } from "./conditions.js";
import { emailChecks } from "./email.js";
import type { Problem, Work } from "./types.js";
import { workpaperChecks } from "./workpaper.js";

export type RuleOutcome =
  /** An opportunity. No problems means the junior followed the rule. */
  | {
      kind: "applied";
      problems: Problem[];
      /** For `each_line` rules: how many table lines were checked, and how many failed. */
      lines?: { total: number; failed: number };
    }
  | { kind: "not_applicable" }
  /** Not checked here: AI-judged, no code for it, or a condition that can't be told.
   * It must never count as followed. */
  | { kind: "unsupported" };

/**
 * Whether the rule's named conditions hold for this work; undefined when that can't be
 * told. An AI-judged rule can have one more condition, `judged`, that only the model decides.
 */
export function ruleApplies(rule: Rule, work: Work): boolean | undefined {
  if (rule.applies_to !== work.type) return false;
  for (const condition of rule.applies_when.when) {
    const answer = holds(condition, work);
    if (!answer) return answer;
  }
  return true;
}

export function runRule(rule: Rule, work: Work): RuleOutcome {
  const applies = ruleApplies(rule, work);
  if (applies === false) return { kind: "not_applicable" };
  if (applies === undefined || rule.check.type !== "deterministic") return { kind: "unsupported" };
  const { function: name, params } = rule.check;
  const problems =
    work.type === "email"
      ? emailChecks[name]?.(work, params, rule.location)
      : workpaperChecks[name]?.(work, params, rule.location);
  if (!problems) return { kind: "unsupported" };
  if (work.type === "email" || rule.applies_when.scope === "item") {
    return { kind: "applied", problems };
  }
  const failed = new Set(
    problems.flatMap(({ span }) => (span && "cells" in span ? span.cells : [])).map(rowOf),
  );
  return {
    kind: "applied",
    problems,
    lines: { total: work.content.lines.length, failed: failed.size },
  };
}

const rowOf = (cell: string) => cell.replace(/\D/g, "");
