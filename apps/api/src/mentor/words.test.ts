/** What the mentor says about each rule (D-030): complete, and no leak below level 3. */
import { readFileSync } from "node:fs";
import {
  type EmailContent,
  parsePlaybookYaml,
  type Rule,
  type WorkpaperContent,
} from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { inputOf, RULES } from "../../test/leak-messages.js";
import { otherArea, shownExample } from "./example.js";
import { hint, opening, whyAndNext } from "./hints.js";
import { findLeak, namesTheChange } from "./leaks.js";
import { type MentorWork, namePlaces, sentences } from "./place.js";
import { reasons } from "./reasons.js";
import type { ReplyInput } from "./reply.js";
import { hints, replies } from "./words.js";

const { rules } = parsePlaybookYaml(
  readFileSync(new URL("../../../../data/firm/playbook.yaml", import.meta.url), "utf8"),
);
const ruleOf = (id: string) => rules.find((rule) => rule.id === id) as Rule;
const email: MentorWork = {
  type: "email",
  content: {
    to: { type: "internal", name: "Ben" },
    subject: "",
    body: "Hello.",
    attachments: [],
  } satisfies EmailContent,
};
const sheet = (title: string, objective = "") =>
  ({
    type: "workpaper",
    content: { header: { title, objective } } as WorkpaperContent,
  }) as MentorWork;

/** Any rule, on work that says nothing: no word is free because the junior wrote it too. */
const bare = (rule: Rule, level: 0 | 1 | 2 = 0): ReplyInput => ({
  rule,
  // What a model finds always has words that it points at.
  places: [{ location: rule.location, quote: rule.check.type === "ai_judged" ? "Hm" : null }],
  unsure: rule.check.type === "ai_judged",
  work: rule.applies_to === "email" ? email : sheet(""),
  section: {
    document: { id: rule.source.document, name: "Standard" },
    section: rule.source.section,
    title: "",
    text: "",
  },
  level,
  conversation: [],
  typed: "Hm?",
});

describe("a reason for every rule", () => {
  it("is there, and no two rules share one", () => {
    expect(rules.filter(({ id }) => !reasons[id]).map(({ id }) => id)).toEqual([]);
    for (const part of ["why", "lookFor", "about"] as const) {
      const all = Object.values(reasons).map((reason) => reason[part]);
      expect(new Set(all).size, part).toBe(all.length);
    }
  });

  it("is one sentence for each part", () => {
    for (const [id, { why, lookFor, about }] of Object.entries(reasons)) {
      expect(sentences(why), id).toHaveLength(1);
      expect(sentences(hints.lookFor.email(lookFor)), id).toHaveLength(1);
      expect(why, id).toMatch(/^[A-Z].*\.$/);
      expect(lookFor, id).toMatch(/[.?]$/);
      expect(about, id).not.toMatch(/[.?]$/);
    }
  });

  it("falls back to general sentences for a rule that has none", () => {
    for (const id of ["COMM-STR-02", "WP-ACC-01"]) {
      const rule = { ...ruleOf(id), id: "OWN-01" };
      const { why, tryNext } = hints;
      expect(whyAndNext(rule)).toEqual([why[rule.applies_to], tryNext[rule.applies_to]]);
      expect(hint(3, bare(rule)).text).toContain(why[rule.applies_to]);
    }
  });
});

describe("the sentences below level 3", () => {
  const changed = (input: ReplyInput) => {
    const place = namePlaces(input.places, input.work);
    const { section, document } = input.section;
    return [
      replies.wrongAbout(reasons[input.rule.id]?.about ?? ""),
      replies.risk(section),
      replies.riskUnsure(section),
      replies.rightIdea,
      replies.rightIdeaUnsure,
      hints.newHere,
      hints.unsure.opening,
      hints.unsure.fine,
      hints.unsure.pointer(place, section, document.name),
      `${replies.doesntKnow} ${hints.unsure.pointer(place, section, document.name)}`,
    ];
  };
  const leaksIn = (input: ReplyInput) =>
    changed(input).flatMap((text) => {
      const leak = findLeak(text, input, true);
      return leak ? [`${input.rule.id}: ${leak}: ${text}`] : [];
    });

  it("give nothing away about any rule of the playbook, says the leak guard's code", () => {
    expect(rules.flatMap((rule) => leaksIn(bare(rule)))).toEqual([]);
  });

  it("nor on the labelled work, at any level", async () => {
    const found: string[] = [];
    for (const rule of RULES) {
      for (const level of [0, 1, 2] as const) {
        found.push(...leaksIn(await inputOf({ rule, level, typed: "Hm?" })));
      }
    }
    expect(found).toEqual([]);
  });

  it("never include a rule's own reason: the model may not say it early either", () => {
    const input = bare(ruleOf("COMM-STR-02"));
    expect(findLeak(reasons["COMM-STR-02"]?.why ?? "", input)).not.toBeNull();
  });
});

describe("the first message", () => {
  const nowhere = bare(ruleOf("COMM-DIS-01"));
  const [question] = ruleOf("COMM-DIS-01").questions ?? [];

  it("is the question when there is no place to mark", () => {
    expect(opening(nowhere)).toEqual({ level: 1, text: question });
    const without = { ...ruleOf("COMM-DIS-01"), questions: undefined };
    expect(opening({ ...nowhere, rule: without })).toMatchObject({
      level: 0,
      text: "Take another look at the text of this email.",
    });
    // The end of an email is a place, also when nothing is there.
    expect(opening(bare(ruleOf("COMM-CONF-01"))).level).toBe(0);
  });

  it("comes before the choice the first time, so it says no question yet", () => {
    const first = { ...nowhere, isFirst: true };
    expect(opening(first)).toEqual({ level: 0, text: hints.newHere });
    // After a dispute, for example, they have talked about it.
    expect(opening(first, ["Thanks."]).text).toBe("Take another look at the text of this email.");
  });

  it("says once that the checker isn't sure", () => {
    const unsure = bare(ruleOf("COMM-TONE-01"));
    const { text } = opening({ ...unsure, places: [{ location: "email.subject" }] });
    expect(text).toBe(
      "I'm not sure that this is a problem. Could you look at the subject line again? If you think it's right, choose “It's fine as it is”.",
    );
    const again = opening({ ...unsure, places: [{ location: "email.subject" }] }, [text]);
    expect(again.text).toBe("Could you look at the subject line again?");
    for (const level of [1, 2, 3] as const) {
      const later = hint(level, unsure)?.text;
      expect(later).not.toContain("not sure");
      expect(later).toContain("?");
    }
  });
});

describe("the example", () => {
  it("is shown without the note for people who write rules", () => {
    const shown = shownExample(ruleOf("COMM-CONF-02"));
    expect(shown).toMatch(/^We have seen/);
    for (const rule of rules) expect(shownExample(rule), rule.id).not.toMatch(/^\((to|sig)/);
    const numbered = { examples: { good: "(1) Agreed to the statement.", bad: "" } };
    expect(shownExample(numbered)).toBe("(1) Agreed to the statement.");
  });

  it("says when it is about another area than the workpaper", () => {
    const rule = ruleOf("WP-CONC-03");
    const about = (title: string, unsure = false) =>
      hint(3, { ...bare(rule), work: sheet(title), unsure }).text;
    expect(about("Trade receivables")).toContain(
      "This example is about cash, but yours should have the same structure: amount, reason, what was done.",
    );
    expect(about("Trade receivables", true)).toContain("yours could have the same structure");
    for (const same of ["Bank reconciliations", "Analysis"]) {
      expect(about(same)).not.toContain("This example is about");
    }
    expect(otherArea(shownExample(rule), email)).toBeUndefined();
  });
});

describe("whether the junior named the change", () => {
  it.each([
    ["COMM-DIS-01", "Someone could take the 42,300 as the final number", false],
    ["COMM-DIS-01", "They can't see that it's a draft", true],
    ["COMM-STR-02", "They don't know which letters I mean or when I need them.", true],
    ["COMM-CONF-02", "A competitor could learn something", false],
    ["COMM-CONF-02", "Northgate can be recognised", true],
    ["COMM-CONF-03", "He can't open C-2", true],
    ["COMM-CONF-03", "He wouldn't get it", false],
    ["COMM-TONE-01", "I should take that out", true],
  ])("%s: %s → %s", (id, typed, expected) => {
    expect(namesTheChange({ ...bare(ruleOf(id)), typed })).toBe(expected);
  });
});
