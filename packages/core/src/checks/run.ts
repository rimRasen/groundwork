/** Runs one rule on one work item (M4.1). Pure: no database, no model. */
import type { CheckFunction, Rule } from "../playbook/index.js";
import { holds } from "./conditions.js";
import { bodyContainsText } from "./email.js";
import type { EmailCheck, Problem, Work } from "./types.js";

/** Checks with code. The rest of the vocabulary follows in M4.2 and M4.3. */
const registry: Partial<Record<CheckFunction, EmailCheck>> = {
  body_contains_text: bodyContainsText,
};

export type RuleOutcome =
  /** An opportunity. No problems means the junior followed the rule. */
  | { kind: "applied"; problems: Problem[] }
  | { kind: "not_applicable" }
  /** Nothing can check this rule yet. It must never count as followed. */
  | { kind: "unsupported" };

export function runRule(rule: Rule, work: Work): RuleOutcome {
  if (rule.applies_to !== work.type) return { kind: "not_applicable" };
  if (rule.check.type !== "deterministic") return { kind: "unsupported" };
  const check = registry[rule.check.function];
  if (!check) return { kind: "unsupported" };

  for (const condition of rule.applies_when.when) {
    const answer = holds(condition, work);
    if (answer === undefined) return { kind: "unsupported" };
    if (!answer) return { kind: "not_applicable" };
  }
  return { kind: "applied", problems: check(work, rule.check.params, rule.location) };
}
