/** Runs one rule on one work item (M4.1). Pure: no database, no model. */
import type { Rule } from "../playbook/index.js";
import { holds } from "./conditions.js";
import { emailChecks } from "./email.js";
import type { Problem, Work } from "./types.js";

export type RuleOutcome =
  /** An opportunity. No problems means the junior followed the rule. */
  | { kind: "applied"; problems: Problem[] }
  | { kind: "not_applicable" }
  /** Nothing can check this rule yet. It must never count as followed. */
  | { kind: "unsupported" };

export function runRule(rule: Rule, work: Work): RuleOutcome {
  if (rule.applies_to !== work.type) return { kind: "not_applicable" };
  if (rule.check.type !== "deterministic") return { kind: "unsupported" };
  const check = emailChecks[rule.check.function];
  if (!check) return { kind: "unsupported" };

  for (const condition of rule.applies_when.when) {
    const answer = holds(condition, work);
    if (answer === undefined) return { kind: "unsupported" };
    if (!answer) return { kind: "not_applicable" };
  }
  return { kind: "applied", problems: check(work, rule.check.params, rule.location) };
}
