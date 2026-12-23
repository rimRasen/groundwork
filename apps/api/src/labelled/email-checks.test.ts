/**
 * Every deterministic email rule on every labelled email (M4.2): it applies exactly where
 * the labels say so, and finds exactly the labelled problems.
 */
import { readFileSync } from "node:fs";
import { parsePlaybookYaml, runRule } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { parseRegister } from "../firm/register.js";
import { type LabelledEmail, loadLabelledEmails } from "./format.js";

const firmFile = (name: string) =>
  readFileSync(new URL(`../../../../data/firm/${name}`, import.meta.url), "utf8");
const playbook = parsePlaybookYaml(firmFile("playbook.yaml"));
const register = parseRegister(firmFile("register.yaml"));
const emails = loadLabelledEmails();
const rules = playbook.rules.filter(
  (rule) => rule.applies_to === "email" && rule.check.type === "deterministic",
);

function workOf(email: LabelledEmail) {
  const { from, to, subject, body, attachments } = email;
  const engagement = register.engagements.find((e) => e.code === email.engagement);
  const client = to.type === "client" && register.clients.find((c) => c.code === to.client);
  return {
    type: "email" as const,
    content: { to, subject, body, attachments },
    context: {
      sender: register.staff[from] ?? "",
      recipientClient: client ? client.name : null,
      auditReportSigned: engagement?.audit_report_signed_on !== undefined,
    },
  };
}

describe.each(rules.map((rule) => [rule.id, rule] as const))("%s", (id, rule) => {
  const results = emails.map((email) => ({ email, outcome: runRule(rule, workOf(email)) }));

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
