import { readFileSync } from "node:fs";
import {
  type EmailContent,
  type Location,
  parsePlaybookYaml,
  type Rule,
  type WorkpaperContent,
} from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { hint, nextLevel, opening, type Topic } from "./hints.js";
import { type MentorWork, namePlaces, type Place, sentences } from "./place.js";

const { rules } = parsePlaybookYaml(
  readFileSync(new URL("../../../../data/firm/playbook.yaml", import.meta.url), "utf8"),
);
const ruleOf = (id: string) => rules.find((r) => r.id === id) as Rule;

const BODY = `Dear Ben,

Thank you for your help during the count.

Could you send the count sheets when you can? We need them for our testing. So far we differ by €6,480.

One. Two here. Three. Four with Northgate in it. Five.

Kind regards,

Lena Fischer
Audit Intern

CONFIDENTIAL: This email is private.
`;
const email = (body = BODY): MentorWork => ({
  type: "email",
  content: {
    to: { type: "internal", name: "Ben" },
    subject: "Count",
    body,
    attachments: [],
  } satisfies EmailContent,
});
const marked = (quote: string, location: Location = "email.body", body = BODY): Place => {
  const start = body.indexOf(quote);
  if (start < 0) throw new Error(`"${quote}" isn't in the body`);
  return { location, quote, span: { start, end: start + quote.length } };
};
const sheet = {
  type: "workpaper",
  content: { header: { title: "", objective: "" } } as WorkpaperContent,
} as MentorWork;
const cells = (location: Location, list: string[], quote?: string): Place => ({
  location,
  span: { cells: list },
  ...(quote ? { quote } : {}),
});

describe("naming a place in an email", () => {
  const name = (...places: Place[]) => namePlaces(places, email());

  it("counts paragraphs the way a person does, without the greeting", () => {
    expect(name(marked("Could you send the count sheets when you can?"))).toBe(
      "the second paragraph",
    );
    expect(name(marked("Dear Ben"))).toBe("the greeting");
    expect(name(marked("CONFIDENTIAL"))).toBe("the end of this email");
  });

  it("adds the sentence in a long paragraph only", () => {
    expect(name(marked("Northgate"))).toBe("the fourth sentence of the third paragraph");
    expect(name(marked("Three. Four with"))).toBe("the third paragraph");
  });

  it("counts a greeting that shares its paragraph with the text", () => {
    const body = "Dear Ben,\nCould you send it?";
    expect(namePlaces([marked("send it", "email.body", body)], email(body))).toBe(
      "the first paragraph",
    );
  });

  it("names the subject line and the signature", () => {
    const subject: Place = {
      location: "email.subject",
      span: { start: 0, end: 5 },
      quote: "Count",
    };
    expect(name(subject)).toBe("the subject line");
    expect(name(marked("Lena Fischer\nAudit Intern", "email.signature"))).toBe("the signature");
  });

  it("doesn't name a part that is missing, only where it would be", () => {
    // A disclaimer, a signature and the notice give no span, or null from the database.
    expect(name({ location: "email.body" })).toBe("the text of this email");
    expect(name({ location: "email.signature", span: null, quote: null })).toBe(
      "the end of this email",
    );
    expect(name({ location: "email.footer" })).toBe("the end of this email");
    expect(name({ location: "email.attachments" })).toBe("the text of this email");
  });

  it("names several places once each, and doesn't list more than three", () => {
    const [first, second] = [marked("your help"), marked("testing")];
    expect(name(first, marked("the count."), second)).toBe(
      "the first paragraph and the second paragraph",
    );
    const subject: Place = { location: "email.subject", span: { start: 0, end: 5 } };
    expect(name(subject, first, second)).toBe(
      "the subject line, the first paragraph and the second paragraph",
    );
    expect(name(subject, first, second, marked("Northgate"))).toBe(
      "the marked places in this email",
    );
  });

  it("falls back to the whole text when a span doesn't fit the body", () => {
    expect(name({ location: "email.body", span: { start: 9000, end: 9001 } })).toBe(
      "the text of this email",
    );
  });
});

describe("naming a place in a workpaper", () => {
  const name = (...places: Place[]) => namePlaces(places, sheet);

  it("gives the cell and the part of the sheet", () => {
    expect(name(cells("wp.totals", ["C12"]))).toBe("cell C12 in the totals");
    expect(name(cells("wp.lines", ["B11"]), cells("wp.lines", ["B13"]))).toBe(
      "cells B11 and B13 in the table",
    );
    expect(name(cells("wp.signoff.preparer", ["B6", "C6"]))).toBe(
      "cells B6 and C6 in the sign-off",
    );
    expect(name(cells("wp.lines.tick", ["F10", "F11", "F12", "F13"]))).toBe(
      "the marked cells in the table",
    );
    expect(name({ location: "wp.legend" })).toBe("the legend");
  });

  it("names the objective and the conclusion only when they are there", () => {
    expect(name(cells("wp.conclusion", ["A24"], "Done."))).toBe("the conclusion");
    expect(name(cells("wp.conclusion", ["A24"]))).toBe("the end of this workpaper");
    expect(name(cells("wp.header.objective", ["B5"], "Bank."))).toBe("the objective");
    expect(name(cells("wp.header.objective", ["B5"]))).toBe("cell B5 in the header");
  });
});

const topic = (change: Partial<Topic> = {}): Topic => ({
  rule: ruleOf("COMM-STR-02"),
  places: [marked("Could you send the count sheets when you can?")],
  unsure: false,
  work: email(),
  section: {
    document: { id: "CCS", name: "Client Communication Standard" },
    section: "2.2",
    title: "Requests",
    text: "The firm's text.",
  },
  ...change,
});
const questions = ["How easily can the client do what you ask?", "What would the client do first?"];

describe("the hint ladder", () => {
  it("says what the policy's examples say", () => {
    expect(hint(0, topic()).text).toBe("Take another look at the second paragraph.");
    expect(hint(2, topic())).toEqual({
      level: 2,
      text: "Section 2.2 of the Client Communication Standard is about this.",
      section: topic().section,
    });
    expect(hint(3, topic()).text).toBe(
      "Here is an example that works: “Could you send the December 2026 statements for both current accounts by Friday 15 January?” Without a date, neither you nor the client knows when the answer is late. In your next client email, look for what you need, for which period and by which day.",
    );
  });

  it("shows a prepared question word for word, and skips level 1 without one", () => {
    const rule = { ...ruleOf("COMM-STR-02"), questions };
    expect(hint(1, topic({ rule }))?.text).toBe(questions[0]);
    expect(hint(1, topic({ rule, question: 1 }))?.text).toBe(questions[1]);
    expect(hint(1, topic({ rule, question: 2 }))?.text).toBe(questions[0]);
    const without = topic({ rule: ruleOf("WP-SIGN-01") });
    expect(hint(1, without)).toBeUndefined();
    expect([nextLevel(0, rule), nextLevel(1, rule), nextLevel(2, rule)]).toEqual([1, 2, 3]);
    expect(nextLevel(0, without.rule)).toBe(2);
  });

  it("asks at every level when the checker isn't sure, and says so only at the start", () => {
    const rule = { ...ruleOf("COMM-STR-02"), questions };
    const unsure = topic({ rule, unsure: true });
    expect(opening(unsure).text).toMatch(
      /^I'm not sure that this is a problem\. Could .*\? If you think/,
    );
    for (const level of [0, 1, 2, 3] as const) {
      expect(hint(level, unsure)?.text).toMatch(/^(How|Could|Would) .*\?/);
    }
  });

  it("puts an example of several lines on its own", () => {
    const { text } = hint(3, topic({ rule: ruleOf("COMM-STR-05") }));
    expect(text).toMatch(
      /^Here is an example that works:\n\nLena Fischer\nAudit Intern\n.*\n.*0321\n\nThe client/,
    );
  });

  it("keeps to the policy's lengths for every rule", () => {
    for (const rule of rules) {
      for (const unsure of [false, true]) {
        const fake = { ...rule, examples: { ...rule.examples, good: "An example." } };
        const work = rule.applies_to === "email" ? email() : sheet;
        const about = topic({ rule: fake, work, places: [{ location: rule.location }], unsure });
        // The example is what the message shows, not one of its sentences.
        const length = (level: 0 | 2 | 3) =>
          sentences(hint(level, about).text.replace("“An example.” ", "")).length;
        expect(length(0), rule.id).toBe(1);
        expect(length(2), rule.id).toBe(1);
        // The two fixed sentences around the opening of an uncertain finding come on top.
        expect(sentences(opening(about).text), rule.id).toHaveLength(unsure ? 3 : 1);
        expect(length(3), rule.id).toBeLessThanOrEqual(4);
      }
    }
  });
});
