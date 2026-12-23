import { describe, expect, it } from "vitest";
import { type PlaybookError, parsePlaybook, parsePlaybookYaml, parseRule } from "./parse.js";

const base = () => ({
  format: "groundwork-playbook/1",
  organization: "Test firm",
  documents: { CCS: "ccs.md" },
  constants: { disclaimer: "These figures are draft." },
  skills: [
    {
      id: "comm.disclaimers",
      area: "Client communication",
      name: "Disclaimers",
      description: "Marking draft figures.",
    },
  ],
  rules: [
    {
      id: "COMM-DIS-01",
      title: "Draft disclaimer",
      statement: "Draft figures carry the disclaimer.",
      skill: "comm.disclaimers",
      severity: "critical",
      source: { document: "CCS", section: "3.1" },
      applies_to: "email",
      applies_when: { when: ["recipient_is_client", "body_contains_amount"] },
      check: {
        type: "deterministic",
        function: "body_contains_text",
        params: { text: "$disclaimer" },
      },
      location: "email.body",
      examples: { good: "€1 … draft.", bad: "€1" },
    },
  ],
});

type Raw = ReturnType<typeof base>;
const issues = (raw: unknown) => {
  try {
    parsePlaybook(raw);
    return [];
  } catch (error) {
    return (error as PlaybookError).issues.map((i) => `${i.path}: ${i.message}`);
  }
};
const withRule = (change: (rule: Record<string, unknown>) => void): Raw => {
  const raw = base();
  change(raw.rules[0] as unknown as Record<string, unknown>);
  return raw;
};

describe("parsePlaybook", () => {
  it("accepts a valid playbook and fills defaults", () => {
    const playbook = parsePlaybook(base());
    const rule = playbook.rules[0];
    expect(rule?.enabled).toBe(true);
    expect(rule?.applies_when.scope).toBe("item");
  });

  it("resolves $constants in params", () => {
    const rule = parsePlaybook(base()).rules[0];
    expect(rule?.check.type === "deterministic" && rule.check.params.text).toBe(
      "These figures are draft.",
    );
  });

  it("reports an unknown skill", () => {
    expect(issues(withRule((r) => (r.skill = "comm.nothing")))).toEqual([
      "rules.0(COMM-DIS-01).skill: unknown skill comm.nothing",
    ]);
  });

  it("reports a condition that belongs to the other work type", () => {
    expect(issues(withRule((r) => (r.applies_when = { when: ["has_tick_marks"] })))).toEqual([
      "rules.0(COMM-DIS-01).applies_when.when: has_tick_marks is not a email condition",
    ]);
  });

  it("reports a location that belongs to the other work type", () => {
    expect(issues(withRule((r) => (r.location = "wp.totals")))).toEqual([
      "rules.0(COMM-DIS-01).location: wp.totals is not a email location",
    ]);
  });

  it("refuses a judged condition on a deterministic rule", () => {
    const found = issues(
      withRule((r) => (r.applies_when = { judged: "The email contains figures." })),
    );
    expect(found).toContain(
      "rules.0(COMM-DIS-01).applies_when.judged: only AI-judged rules can have a judged condition",
    );
  });

  it("reports an unknown check function and an unknown constant", () => {
    expect(
      issues(withRule((r) => (r.check = { type: "deterministic", function: "is_nice" })))[0],
    ).toMatch(/^rules\.0\.check\.function/);
    expect(
      issues(
        withRule(
          (r) =>
            (r.check = {
              type: "deterministic",
              function: "body_contains_text",
              params: { text: "$nope" },
            }),
        ),
      ),
    ).toEqual(["rules.0(COMM-DIS-01).check: unknown constant $nope"]);
  });

  it("reports params the check function can't run with", () => {
    const check = (fn: string, params: Record<string, unknown>) =>
      issues(withRule((r) => (r.check = { type: "deterministic", function: fn, params })));
    expect(check("body_contains_text", {})[0]).toMatch(
      /^rules\.0\(COMM-DIS-01\)\.check\.params\.text: /,
    );
    expect(check("subject_matches", { pattern: "([" })).toEqual([
      "rules.0(COMM-DIS-01).check.params.pattern: must be a valid regular expression",
    ]);
    expect(check("ends_with_text", { text: "x", txet: "y" })).toHaveLength(1);
  });

  it("reports duplicate rule ids and unknown documents together", () => {
    const raw = base();
    const copy = JSON.parse(JSON.stringify(raw.rules[0])) as Raw["rules"][number];
    raw.rules.push({ ...copy, source: { document: "XYZ", section: "1" } });
    expect(issues(raw)).toEqual([
      "rules.1(COMM-DIS-01).id: duplicate rule id",
      "rules.1(COMM-DIS-01).source.document: unknown document XYZ",
    ]);
  });

  it("rejects unknown fields so typos don't pass silently", () => {
    expect(issues(withRule((r) => (r.severety = "minor")))[0]).toMatch(/rules\.0/);
  });

  it("accepts one or two prepared questions, and none (D-023)", () => {
    const first = "What could the client tell their board after reading this?";
    const second = "What might someone decide after reading this email?";
    const read = (questions: string[]) =>
      parsePlaybook(withRule((r) => (r.questions = questions))).rules[0]?.questions;
    expect(read([first])).toEqual([first]);
    expect(read([first, second])).toEqual([first, second]);
    expect(parsePlaybook(base()).rules[0]).not.toHaveProperty("questions");
  });

  it("refuses questions the mentor couldn't show word for word", () => {
    const good = "What might someone decide after reading this?";
    const wrong = (questions: unknown) => issues(withRule((r) => (r.questions = questions)));
    expect(wrong([])).toHaveLength(1);
    expect(wrong([good, good, good])).toHaveLength(1);
    expect(wrong([good, "Take another look."])).toEqual([
      "rules.0.questions.1: must be one sentence that ends with a question mark",
    ]);
    for (const question of [
      "Read this as the client. What would you do?",
      "What would they do? Why?",
      "What would they\ndo?",
      " What would they do?",
      "?",
    ]) {
      expect(wrong([question]), question).toHaveLength(1);
    }
    expect(wrong([`What ${"very ".repeat(40)}long thing is this?`])).toHaveLength(1);
  });

  it("reads YAML and reports invalid YAML", () => {
    expect(() => parsePlaybookYaml("format: [unclosed")).toThrow(/not valid YAML/);
  });
});

describe("parseRule", () => {
  const { documents, skills, rules } = parsePlaybook(base());
  const rule = rules[0];
  const paths = (raw: unknown) => {
    try {
      parseRule(raw, { documents, skills });
      return [];
    } catch (error) {
      return (error as PlaybookError).issues.map((issue) => issue.path);
    }
  };

  it("accepts a rule whose constants are filled in", () => {
    expect(parseRule(rule, { documents, skills })).toEqual(rule);
  });

  it("names wrong fields from the rule, not from a file", () => {
    expect(paths({ ...rule, title: "" })).toEqual(["title"]);
    expect(paths({ ...rule, skill: "comm.other", location: "wp.totals" })).toEqual([
      "skill",
      "location",
    ]);
    expect(paths("not a rule")).toEqual(["(root)"]);
  });
});
