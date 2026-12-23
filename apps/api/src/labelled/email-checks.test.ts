/**
 * Every deterministic email rule on every labelled email (M4.2): it applies exactly where
 * the labels say so, and finds exactly the labelled problems.
 */
import { runRule } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { loadLabelledEmails } from "./format.js";
import { emailWork, playbook } from "./work.js";

const emails = loadLabelledEmails();
const rules = playbook.rules.filter(
  (rule) => rule.applies_to === "email" && rule.check.type === "deterministic",
);

describe.each(rules.map((rule) => [rule.id, rule] as const))("%s", (id, rule) => {
  const results = emails.map((email) => ({ email, outcome: runRule(rule, emailWork(email)) }));

  it("applies where the labels say so", () => {
    const applied = results.filter((r) => r.outcome.kind === "applied").map((r) => r.email.id);
    const labelled = emails.filter((e) => e.labels.opportunities.includes(id)).map((e) => e.id);
    expect(applied).toEqual(labelled);
  });

  it("finds the labelled problems and no others", () => {
    const found = results
      .filter((r) => r.outcome.kind === "applied" && r.outcome.problems.length > 0)
      .map((r) => r.email.id);
    const labelled = emails
      .filter((e) => e.labels.violations.some((v) => v.rule === id))
      .map((e) => e.id);
    expect(found).toEqual(labelled);
    expect(labelled.length).toBeGreaterThan(0);
  });
});
