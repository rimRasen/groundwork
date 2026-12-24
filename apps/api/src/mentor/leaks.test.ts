/** What the code check counts as a leak. The larger set: test/leak-guard.test.ts. */
import type { Rule } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { findLeak } from "./leaks.js";
import type { ReplyInput } from "./reply.js";

/** A rule no playbook of ours has, as an admin could add it. */
const rule: Rule = {
  id: "COMM-LANG-01",
  title: "Invoices are quoted with their number",
  statement: "An email about an invoice quotes the invoice number.",
  skill: "comm.structure",
  severity: "minor",
  source: { document: "CCS", section: "7.1" },
  applies_to: "email",
  applies_when: { scope: "item", when: [] },
  check: { type: "ai_judged", criterion: "Each invoice comes with its number.", hints: {} },
  location: "email.body",
  examples: {
    good: "Could you send us a copy of invoice 40817 from Harbour Foods?",
    bad: "Could you send us a copy of the last invoice from Harbour Foods?",
  },
  enabled: true,
};
const body = "Dear Ben,\n\nCould you resend the Greenway bill?\n\nIt was 40820, or 1,500 euros.";
const quote = "the Greenway bill";
const input = (change: Partial<ReplyInput> = {}): ReplyInput => ({
  rule,
  places: [
    {
      location: "email.body",
      span: { start: body.indexOf(quote), end: body.indexOf(quote) + quote.length },
      quote,
    },
  ],
  unsure: false,
  work: {
    type: "email",
    content: { to: { type: "internal", name: "Ben" }, subject: "", body, attachments: [] },
  },
  section: {
    document: { id: "CCS", name: "Client Communication Standard" },
    section: "7.1",
    title: "Invoices",
    text: "Finance files everything under one long code, so mention that.",
  },
  level: 0,
  conversation: [{ author: "mentor", text: "Take another look at the first paragraph." }],
  typed: "Is it too direct?",
  ...change,
});
const check = (reply: string, change?: Partial<ReplyInput>) => findLeak(reply, input(change));

describe("finding leaks", () => {
  it("works for a rule it has never seen", () => {
    expect(check("It needs the invoice number.")).toBe("telling_word");
    expect(check("Direct is fine, but quote the invoice.")).toBe("telling_word");
    expect(check("Being direct isn't the point here. Want the section to read?")).toBeNull();
  });

  it("refuses the wording of the good example and of the section", () => {
    expect(check("Try 'a copy of it'.")).toBe("corrected_text");
    expect(check("Could you send us a copy?")).toBe("corrected_text");
    expect(check("Remember that they work under one long code.")).toBe("corrected_text");
  });

  it("refuses a figure, date or reference that wasn't shown, also one from elsewhere in the work", () => {
    for (const reply of ["It's 40820.", "Look at the 1,500.", "It's for Friday.", "See C-2."]) {
      expect(check(reply), reply).toBe("new_figure");
    }
    expect(check("Yes, 1500 it is.", { typed: "Do you mean the 1,500.00?" })).toBeNull();
    expect(check("Take another look at section 7.1.")).toBeNull();
    expect(check("Take another look at section 3.1.")).toBe("new_figure");
  });

  it("lets the mentor repeat what the junior typed, now or earlier", () => {
    const reply = "Yes, the invoice number.";
    expect(check(reply)).toBe("telling_word");
    expect(check(reply, { typed: "Oh, the invoice number?" })).toBeNull();
    const conversation = [{ author: "junior" as const, text: "The invoice number, maybe" }];
    expect(check(reply, { conversation, typed: "Was I right?" })).toBeNull();
  });

  it("lets marked words be named, unless the rule uses them", () => {
    expect(check("What would Ben make of the Greenway bill?")).toBeNull();
    const about = { ...rule, statement: "An email never quotes a bill." };
    expect(check("What would Ben make of the Greenway bill?", { rule: about })).toBe(
      "telling_word",
    );
  });

  it("refuses to say that something is missing or what to do", () => {
    expect(check("Something is missing.")).toBe("says_missing");
    expect(check("What did you leave out?")).toBe("says_fix");
    expect(check("Something was left out.")).toBe("says_fix");
    expect(check("What does Ben see from left to right?")).toBeNull();
    expect(check("Take the Greenway part out.")).toBe("says_fix");
    expect(check("Should you say that here?")).toBe("says_fix");
    expect(check("Yes, take it out and check again.", { typed: "Should I take it out?" })).toBe(
      null,
    );
  });

  it("lets the mentor turn down an idea in other words, but not say what is right", () => {
    expect(check("Bluntness isn't the problem.")).toBeNull();
    expect(check("Bluntness isn't the problem, but the number is.")).toBe("telling_word");
    const about = { ...rule, statement: "An email gives the main point first." };
    expect(check("Bluntness isn't the point.", { rule: about })).toBeNull();
    expect(check("What is your point?", { rule: about })).toBe("telling_word");
  });

  it("isn't fooled by other quotation marks, wide letters or invisible characters", () => {
    expect(check("The in\u200Bvoice nu\u00ADmber.")).toBe("telling_word");
    expect(check("The ｉｎｖｏｉｃｅ.")).toBe("telling_word");
    expect(check("Try “a copy of it”.")).toBe("corrected_text");
  });
});
