// @vitest-environment node
/** The form and the rule model must agree, or an edit could break a rule unseen (M3.4). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHECK_PARAMS } from "../../../../../packages/core/src/playbook/params.js";
import { parsePlaybookYaml } from "../../../../../packages/core/src/playbook/parse.js";
import { changedParts, fieldsOf, PARAMS, readForm, shownAs, whereRefused } from "./rule-form";
import type { Rule } from "./rules";

const file = new URL("../../../../../data/firm/playbook.yaml", import.meta.url);
const rules = parsePlaybookYaml(readFileSync(file, "utf8")).rules as unknown as Rule[];
const rule = (id: string) => rules.find((one) => one.id === id) ?? expect.fail(`no rule ${id}`);

/** What the browser sends for this rule, with some fields typed over. */
function sent(of: Rule, typed: Record<string, string | string[]> = {}) {
  const form = new FormData();
  for (const field of fieldsOf(of)) {
    const value = typed[field.path] ?? shownAs(of, field);
    const values = Array.isArray(value) ? value : [value];
    // A checkbox that is off isn't sent at all.
    for (const one of values) {
      if (field.kind !== "flag" || one) form.append(field.path, one.replaceAll("\n", "\r\n"));
    }
  }
  return form;
}
const edited = (id: string, typed: Record<string, string | string[]>) =>
  readForm(sent(rule(id), typed), rule(id));

describe("the form of a rule", () => {
  it.each(rules.map(({ id }) => id))("gives %s back unchanged when nothing is typed", (id) => {
    expect(readForm(sent(rule(id)), rule(id))).toEqual(rule(id));
  });

  it("covers every setting of every exact check that has more than one possible value", () => {
    type Def = { type: string; innerType?: { def: Def }; entries?: object; element?: { def: Def } };
    const inner = (def: Def): Def => (def.innerType ? inner(def.innerType.def) : def);
    for (const [name, schema] of Object.entries(CHECK_PARAMS)) {
      const fields = PARAMS[name as keyof typeof PARAMS] as Record<string, { choices?: string[] }>;
      const open = Object.entries(schema.shape as unknown as Record<string, { def: Def }>)
        .map(([key, value]) => [key, inner(value.def)] as const)
        .filter(([, def]) => def.type !== "literal");
      expect([name, Object.keys(fields).sort()]).toEqual([name, open.map(([key]) => key).sort()]);
      for (const [key, def] of open) {
        const entries = def.entries ?? def.element?.def.entries;
        expect([name, key, fields[key]?.choices]).toEqual([
          name,
          key,
          entries && Object.keys(entries),
        ]);
      }
    }
  });

  it("puts each kind of value back as what the check needs", () => {
    const check = (id: string, typed: Record<string, string | string[]>) => {
      const { check } = edited(id, typed);
      return check.type === "deterministic" ? check.params : check.hints;
    };
    expect(
      check("COMM-TONE-02", { "check.params.terms": " asap \n\nciao", "check.params.emoji": "" }),
    ).toEqual({ terms: ["asap", "ciao"], emoji: false, repeated_punctuation: true });
    expect(
      check("WP-ACC-01", { "check.params.amounts": ["per_client", "difference"] }),
    ).toMatchObject({
      amounts: ["per_client", "difference"],
      tolerance: 0.5,
    });
    expect(check("WP-ACC-01", { "check.params.tolerance": "2" })).toMatchObject({ tolerance: 2 });
    // Nothing isn't zero, and an empty pattern would match everything: the API refuses null.
    expect(check("WP-ACC-01", { "check.params.tolerance": "" })).toMatchObject({ tolerance: null });
    expect(check("COMM-STR-01", { "check.params.pattern": " " })).toEqual({ pattern: null });
    expect(check("WP-EVID-01", { "check.hints.usual_mistakes": "ok\nfine" })).toEqual({
      usual_mistakes: ["ok", "fine"],
    });
  });

  it("leaves out what is optional and empty", () => {
    const one = edited("COMM-STR-02", {
      "applies_when.judged": "",
      "questions.0": "",
      "questions.1": "What is missing?",
    });
    expect(one.applies_when).toEqual({ scope: "item", when: ["recipient_is_client"] });
    expect(one.questions).toEqual(["What is missing?"]);
    const none = edited("COMM-STR-02", { "questions.0": " ", "questions.1": "" });
    expect(none).not.toHaveProperty("questions");
    const noPattern = edited("COMM-CONF-03", { "check.params.ref_pattern": "" });
    expect(noPattern.check).not.toHaveProperty("params.ref_pattern");
  });

  it("finds the field that a refusal is about", () => {
    const of = rule("COMM-STR-02");
    // The API counts the questions it gets, and the first box was empty.
    const second = sent(of, { "questions.0": "", "questions.1": "No question." });
    expect(whereRefused(["questions.0"], second, of)).toEqual(["questions.1"]);
    expect(whereRefused(["questions.0", "title"], sent(of), of)).toEqual(["questions.0", "title"]);
    const signature = rule("COMM-STR-05");
    expect(whereRefused(["check.params.require.1"], sent(signature), signature)).toEqual([
      "check.params.require",
    ]);
    // The API names only the check when a value looks like the name of a constant.
    const text = rule("COMM-DIS-01");
    const dollar = sent(text, { "check.params.text": "$100 is draft." });
    expect(whereRefused(["check"], dollar, text)).toEqual(["check.params.text"]);
    expect(whereRefused(["location"], sent(of), of)).toEqual(["location"]);
  });

  it("names the parts in which two versions differ", () => {
    const of = rule("COMM-STR-02");
    expect(changedParts(of, of)).toEqual([]);
    const { questions: _, ...without } = of;
    expect(changedParts(of, { ...without, title: "Other" })).toEqual(["title", "questions"]);
  });
});
