import { describe, expect, it } from "vitest";
import type { Rule } from "../playbook/index.js";
import type { EmailContent } from "../work/email.js";
import { ruleApplies, runRule } from "./run.js";
import type { EmailWork, WorkpaperWork } from "./types.js";

const rule = (change: Partial<Rule> = {}): Rule => ({
  id: "COMM-DIS-01",
  title: "Draft disclaimer",
  statement: "Draft figures carry the disclaimer.",
  skill: "comm.disclaimers",
  severity: "critical",
  source: { document: "CCS", section: "3.1" },
  applies_to: "email",
  applies_when: { scope: "item", when: ["recipient_is_client", "body_contains_amount"] },
  check: {
    type: "deterministic",
    function: "body_contains_text",
    params: { text: "These figures are draft." },
  },
  location: "email.body",
  examples: { good: "good", bad: "bad" },
  enabled: true,
  ...change,
});
const email = (
  body: string,
  to: EmailContent["to"] = { type: "client", client: "TWB", name: "" },
): EmailWork => ({
  type: "email",
  content: { to, subject: "", body, attachments: [] },
  context: { sender: "Lena Fischer", recipientClient: null, auditReportSigned: false },
});

describe("runRule", () => {
  it("finds a missing text, and points at the place without a quote", () => {
    expect(runRule(rule(), email("Revenue is €8.2 million."))).toEqual({
      kind: "applied",
      problems: [{ location: "email.body" }],
    });
  });

  it("counts a followed rule as applied, whatever the line breaks", () => {
    const work = email("Revenue is €8.2 million. These figures\n  are draft.");
    expect(runRule(rule(), work)).toEqual({ kind: "applied", problems: [] });
  });

  it("doesn't apply unless every condition holds", () => {
    expect(runRule(rule(), email("Hello"))).toEqual({ kind: "not_applicable" });
    const internal = email("It is €5.", { type: "internal", name: "" });
    expect(runRule(rule(), internal)).toEqual({ kind: "not_applicable" });
    expect(runRule(rule({ applies_to: "workpaper" }), email("€5"))).toEqual({
      kind: "not_applicable",
    });
  });

  it("stops applying once the audit report is signed", () => {
    const when: Rule["applies_when"]["when"] = ["body_contains_amount", "audit_report_unsigned"];
    const draft = rule({ applies_when: { scope: "item", when } });
    const work = email("Revenue is €8.2 million.");
    expect(runRule(draft, work).kind).toBe("applied");
    const signed = { ...work, context: { ...work.context, auditReportSigned: true } };
    expect(runRule(draft, signed)).toEqual({ kind: "not_applicable" });
  });

  it("never treats a rule it can't check as followed", () => {
    const judged = rule({ check: { type: "ai_judged", criterion: "x".repeat(20), hints: {} } });
    expect(runRule(judged, email("€5"))).toEqual({ kind: "unsupported" });
  });

  it("tells whether an AI-judged rule applies, by the same conditions", () => {
    const check = { type: "ai_judged" as const, criterion: "x".repeat(20), hints: {} };
    const judged = rule({ check });
    expect(ruleApplies(judged, email("€5"))).toBe(true);
    expect(ruleApplies(judged, email("Hello"))).toBe(false);
    expect(ruleApplies({ ...judged, applies_to: "workpaper" }, email("€5"))).toBe(false);
  });

  it("can't tell whether a rule applies when one of its conditions can't be told", () => {
    const references = rule({
      applies_to: "workpaper",
      applies_when: { scope: "item", when: ["has_workpaper_references"] },
    });
    const content = { lines: [{ source: "C-2" }] } as WorkpaperWork["content"];
    const work = (engagementIndex: string[]): WorkpaperWork => ({
      type: "workpaper",
      content,
      context: { engagementIndex, staffInitials: [] },
    });
    expect(ruleApplies(references, work([]))).toBeUndefined();
    expect(ruleApplies(references, work(["C-1"]))).toBe(true);
  });

  it.each([
    ["€8.2 million", true],
    ["EUR 1,200", true],
    ["about 300 euros", true],
    ["on 31 December 2026", false],
    ["section 3.1", false],
  ])("sees an amount in %j: %s", (body, applies) => {
    expect(runRule(rule(), email(body)).kind).toBe(applies ? "applied" : "not_applicable");
  });
});
